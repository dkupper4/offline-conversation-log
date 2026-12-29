-- Conversation log: tables, privacy rules and the one function that saves changes.

-- Tables ---------------------------------------------------------------------

create table public.conversations (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  person_name text not null check (btrim(person_name) <> '' and char_length(person_name) <= 120),
  met_on date not null,
  notes text not null default '' check (char_length(notes) <= 4000),
  follow_up text not null default '' check (char_length(follow_up) <= 500),
  follow_up_on date,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  -- For each field: the version it last changed at, and which side changed it.
  -- Example: {"notes": {"version": 3, "source": "phone"}}
  field_history jsonb not null default '{}'
);

-- One row per change the server has accepted, so a retry is never applied twice.
create table public.applied_changes (
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  change_id uuid not null,
  conversation_id uuid not null
    references public.conversations (id) on delete cascade deferrable initially deferred,
  applied_at timestamptz not null default now(),
  primary key (owner_id, change_id)
);

-- The value that lost whenever both sides edited the same field.
create table public.conflicts (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  field text not null
    check (field in ('person_name', 'met_on', 'notes', 'follow_up', 'follow_up_on')),
  kept_value text check (char_length(kept_value) <= 4000),
  other_value text check (char_length(other_value) <= 4000),
  rule text not null check (rule in ('phone_wins', 'office_wins')),
  created_at timestamptz not null default now()
);

create index on public.conversations (owner_id);
create index on public.applied_changes (conversation_id);
create index on public.conflicts (owner_id);
create index on public.conflicts (conversation_id);

-- Triggers -------------------------------------------------------------------

-- The server, never the caller, sets the version, time and field history.
create function public.stamp_conversation() returns trigger
language plpgsql set search_path = '' as $$
declare
  -- save_change() sets this. Any other write, such as a dashboard edit, is staff.
  source text := coalesce(nullif(current_setting('app.change_source', true), ''), 'office');
  field text;
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    new.field_history := '{}';
  else
    new.version := old.version + 1;
    new.field_history := old.field_history;
  end if;
  new.updated_at := now();

  foreach field in array array['person_name', 'met_on', 'notes', 'follow_up', 'follow_up_on'] loop
    if tg_op = 'INSERT' or to_jsonb(new) -> field is distinct from to_jsonb(old) -> field then
      new.field_history := new.field_history || jsonb_build_object(
        field, jsonb_build_object('version', new.version, 'source', source));
    end if;
  end loop;
  return new;
end;
$$;

create trigger stamp_conversation before insert or update on public.conversations
  for each row execute function public.stamp_conversation();

-- Caps rows per user, because anyone can start an anonymous session.
create function public.limit_rows() returns trigger
language plpgsql set search_path = '' as $$
declare
  existing integer;
begin
  -- One insert at a time per user, so parallel requests can't slip past the cap.
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));
  execute format('select count(*) from public.%I where owner_id = $1', tg_table_name)
    into existing using new.owner_id;
  if existing >= tg_argv[0]::integer then
    raise exception 'Demo limit reached for %', tg_table_name using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger limit_rows before insert on public.conversations
  for each row execute function public.limit_rows(200);
create trigger limit_rows before insert on public.applied_changes
  for each row execute function public.limit_rows(2000);
create trigger limit_rows before insert on public.conflicts
  for each row execute function public.limit_rows(500);

-- Privacy --------------------------------------------------------------------

alter table public.conversations enable row level security;
alter table public.applied_changes enable row level security;
alter table public.conflicts enable row level security;

-- Grants decide which actions are possible at all. There is no delete, and
-- version, updated_at and field_history can't be written directly.
revoke all on public.conversations, public.applied_changes, public.conflicts
  from public, anon, authenticated;
grant select on public.conversations, public.applied_changes, public.conflicts to authenticated;
grant insert (id, owner_id, person_name, met_on, notes, follow_up, follow_up_on)
  on public.conversations to authenticated;
grant update (person_name, met_on, notes, follow_up, follow_up_on)
  on public.conversations to authenticated;
grant insert (change_id, owner_id, conversation_id) on public.applied_changes to authenticated;
grant insert (conversation_id, owner_id, field, kept_value, other_value, rule)
  on public.conflicts to authenticated;

-- Policies decide which rows. Every rule is "only your own".
create policy "Read own conversations" on public.conversations
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Add own conversations" on public.conversations
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Change own conversations" on public.conversations
  for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

create policy "Read own applied changes" on public.applied_changes
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Add own applied changes" on public.applied_changes
  for insert to authenticated with check ((select auth.uid()) = owner_id);

create policy "Read own conflicts" on public.conflicts
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Add conflicts to own conversations" on public.conflicts
  for insert to authenticated with check (
    (select auth.uid()) = owner_id
    and exists (select 1 from public.conversations c where c.id = conversation_id)
  );

-- Saving a change ------------------------------------------------------------

-- Applies one change and returns the entry as it now stands. Everything in here
-- succeeds or fails together. "security invoker" means it runs as the person
-- calling it, so the policies above still apply.
--
-- p_source is taken on trust, which is fine for a demo where one person plays
-- both sides. A real app must work it out from the signed-in person's role.
create function public.save_change(
  p_change_id uuid,
  p_conversation_id uuid,
  p_base_version integer,
  p_fields jsonb,
  p_source text default 'phone'
) returns public.conversations
language plpgsql security invoker set search_path = '' as $$
declare
  phone_wins constant text[] := array['notes', 'follow_up'];
  office_wins constant text[] := array['person_name', 'met_on', 'follow_up_on'];
  saved public.conversations;
  incoming public.conversations;
  accepted jsonb := p_fields;
  field text;
  last_change jsonb;
  saved_value text;
  incoming_value text;
  winner text;
begin
  if p_source is null or p_source not in ('phone', 'office') then
    raise exception 'Unknown source' using errcode = 'invalid_parameter_value';
  end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' or p_base_version is null then
    raise exception 'Invalid change' using errcode = 'invalid_parameter_value';
  end if;
  for field in select jsonb_object_keys(p_fields) loop
    if field <> all (phone_wins || office_wins) then
      raise exception 'Unknown field %', field using errcode = 'invalid_parameter_value';
    end if;
  end loop;

  -- Claim the change first. If it was already applied, this is a retry.
  insert into public.applied_changes (change_id, conversation_id)
    values (p_change_id, p_conversation_id)
    on conflict (owner_id, change_id) do nothing;
  if not found then
    select * into saved from public.conversations where id = p_conversation_id;
    return saved;
  end if;

  perform set_config('app.change_source', p_source, true);

  -- Lock the entry so two changes to it can't be compared at the same time.
  select * into saved from public.conversations where id = p_conversation_id for update;

  if not found then
    if p_base_version <> 0 then
      raise exception 'Entry not found' using errcode = 'no_data_found';
    end if;
    incoming := jsonb_populate_record(null::public.conversations, p_fields);
    insert into public.conversations (id, person_name, met_on, notes, follow_up, follow_up_on)
      values (p_conversation_id, incoming.person_name, incoming.met_on,
        coalesce(incoming.notes, ''), coalesce(incoming.follow_up, ''), incoming.follow_up_on)
      returning * into saved;
    return saved;
  end if;

  incoming := jsonb_populate_record(saved, p_fields);
  for field in select jsonb_object_keys(p_fields) loop
    last_change := saved.field_history -> field;
    saved_value := to_jsonb(saved) ->> field;
    incoming_value := to_jsonb(incoming) ->> field;

    -- A conflict needs all three: the field changed after the version this edit
    -- started from, the other side changed it, and the values differ.
    if (last_change ->> 'version')::integer > p_base_version
      and last_change ->> 'source' <> p_source
      and saved_value is distinct from incoming_value
    then
      winner := case when field = any (phone_wins) then 'phone' else 'office' end;
      if winner <> p_source then
        accepted := accepted - field;
      end if;
      insert into public.conflicts (conversation_id, field, kept_value, other_value, rule)
        values (
          p_conversation_id,
          field,
          case when winner = p_source then incoming_value else saved_value end,
          case when winner = p_source then saved_value else incoming_value end,
          winner || '_wins'
        );
    end if;
  end loop;

  incoming := jsonb_populate_record(saved, accepted);
  if incoming is distinct from saved then
    update public.conversations set
      person_name = incoming.person_name,
      met_on = incoming.met_on,
      notes = incoming.notes,
      follow_up = incoming.follow_up,
      follow_up_on = incoming.follow_up_on
    where id = p_conversation_id
    returning * into saved;
  end if;
  return saved;
end;
$$;

-- Postgres lets everyone run new functions unless told otherwise.
revoke execute on function public.stamp_conversation(), public.limit_rows()
  from public, anon, authenticated;
revoke execute on function public.save_change(uuid, uuid, integer, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.save_change(uuid, uuid, integer, jsonb, text) to authenticated;
