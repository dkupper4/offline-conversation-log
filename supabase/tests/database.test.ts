import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb, runAs, USER_A, USER_B } from './testDb';

interface Row {
  id: string;
  version: number;
  person_name: string;
  notes: string;
  follow_up: string;
}

const NEW = { person_name: 'Ana Example', met_on: '2027-01-05', notes: 'First', follow_up: '' };
let pg: PGlite;
let id: string;

async function save(
  fields: object,
  { user = USER_A, base = 1, source = 'phone', change = randomUUID() as string, entry = id } = {},
) {
  const rows = await runAs<Row>(pg, user, 'select * from public.save_change($1,$2,$3,$4,$5)', [
    change,
    entry,
    base,
    JSON.stringify(fields),
    source,
  ]);
  return rows[0]!;
}
const conflicts = () =>
  runAs(pg, USER_A, 'select field, kept_value, other_value, rule from public.conflicts');
const current = async () =>
  (await runAs<Row>(pg, USER_A, 'select * from public.conversations where id = $1', [id]))[0]!;

beforeAll(async () => {
  pg = await createTestDb();
});
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec('truncate public.conversations, public.applied_changes, public.conflicts');
  id = randomUUID();
  await save(NEW, { base: 0 });
});

describe('privacy', () => {
  it('hides one user’s entries, conflicts and change log from another', async () => {
    await save({ notes: 'Office' }, { source: 'office' });
    await save({ notes: 'Phone' });
    for (const table of ['conversations', 'conflicts', 'applied_changes']) {
      expect((await runAs(pg, USER_A, `select * from public.${table}`)).length).toBeGreaterThan(0);
      expect(await runAs(pg, USER_B, `select * from public.${table}`)).toEqual([]);
    }
  });

  it('stops another user changing an entry, directly or through the function', async () => {
    const changed = await runAs(
      pg,
      USER_B,
      `update public.conversations set notes = 'Stolen' returning id`,
    );
    expect(changed).toEqual([]);
    await expect(save({ notes: 'Stolen' }, { user: USER_B })).rejects.toThrow('Entry not found');
    await expect(save(NEW, { user: USER_B, base: 0 })).rejects.toThrow('duplicate key');
    expect((await current()).notes).toBe('First');
  });

  it('stops a user creating entries or conflicts that belong to someone else', async () => {
    await expect(
      runAs(
        pg,
        USER_B,
        `insert into public.conversations (id, owner_id, person_name, met_on)
         values ($1, $2, 'Planted', '2027-01-05')`,
        [randomUUID(), USER_A],
      ),
    ).rejects.toThrow('row-level security');
    await expect(
      runAs(
        pg,
        USER_B,
        `insert into public.conflicts (conversation_id, field, rule) values ($1, 'notes', 'phone_wins')`,
        [id],
      ),
    ).rejects.toThrow('row-level security');
  });

  it('gives signed-out visitors nothing', async () => {
    for (const table of ['conversations', 'conflicts', 'applied_changes']) {
      await expect(runAs(pg, null, `select * from public.${table}`)).rejects.toThrow(
        'permission denied',
      );
    }
    await expect(
      runAs(pg, null, `select public.save_change($1,$2,0,'{}')`, [randomUUID(), id]),
    ).rejects.toThrow('permission denied');
  });

  it('blocks deleting, and setting the version or owner by hand', async () => {
    for (const sql of [
      'delete from public.conversations',
      'update public.conversations set version = 99',
      `update public.conversations set owner_id = '${USER_B}'`,
      `update public.conversations set field_history = '{}'`,
      'truncate public.conversations cascade',
    ]) {
      await expect(runAs(pg, USER_A, sql)).rejects.toThrow('permission denied');
    }
  });
});

describe('limits', () => {
  it('rejects long text, blank names and unknown fields', async () => {
    await expect(save({ notes: 'x'.repeat(4001) })).rejects.toThrow('check constraint');
    await expect(save({ person_name: ' ' })).rejects.toThrow('check constraint');
    await expect(save({ owner_id: USER_B })).rejects.toThrow('Unknown field');
  });

  it('stops at 200 entries per user without affecting others', async () => {
    await runAs(
      pg,
      USER_A,
      `insert into public.conversations (id, person_name, met_on)
       select gen_random_uuid(), 'Filler', '2027-01-05' from generate_series(1, 199)`,
    );
    await expect(save(NEW, { base: 0, entry: randomUUID() })).rejects.toThrow('Demo limit');
    await save(NEW, { base: 0, entry: randomUUID(), user: USER_B });
  });
});

describe('saving changes', () => {
  it('applies a repeated change only once', async () => {
    const change = randomUUID();
    await save({ notes: 'Second' }, { change });
    await save({ notes: 'Third' }, { base: 2 });
    expect(await save({ notes: 'Second' }, { change })).toMatchObject({ notes: 'Third', version: 3 });
  });

  it('leaves no trace of a change that fails, so it can be retried', async () => {
    const change = randomUUID();
    await expect(save({ notes: 'x'.repeat(4001) }, { change })).rejects.toThrow();
    expect(await save({ notes: 'Shorter' }, { change })).toMatchObject({ notes: 'Shorter' });
  });

  it('keeps both edits when different fields changed', async () => {
    await save({ person_name: 'Ana Corrected' }, { source: 'office' });
    expect(await save({ notes: 'From phone' })).toMatchObject({
      person_name: 'Ana Corrected',
      notes: 'From phone',
      version: 3,
    });
    expect(await conflicts()).toEqual([]);
  });

  it.each([
    ['notes', 'Office', 'Phone'],
    ['follow_up', 'Office', 'Phone'],
  ])('lets the phone win on %s and keeps the office value', async (field, office, phone) => {
    await save({ [field]: office }, { source: 'office' });
    expect(await save({ [field]: phone })).toMatchObject({ [field]: phone });
    expect(await conflicts()).toEqual([
      { field, kept_value: phone, other_value: office, rule: 'phone_wins' },
    ]);
  });

  it.each([
    ['person_name', 'Office', 'Phone'],
    ['met_on', '2027-01-06', '2027-01-07'],
    ['follow_up_on', '2027-01-06', '2027-01-07'],
  ])('lets the office win on %s and keeps the phone value', async (field, office, phone) => {
    await save({ [field]: office }, { source: 'office' });
    expect((await save({ [field]: phone })).version).toBe(2);
    expect(await conflicts()).toEqual([
      { field, kept_value: office, other_value: phone, rule: 'office_wins' },
    ]);
  });

  it('does not treat several offline edits from one phone as a conflict', async () => {
    await save({ notes: 'Second' });
    expect(await save({ notes: 'Third' })).toMatchObject({ notes: 'Third' });
    expect(await conflicts()).toEqual([]);
  });

  it('still finds an office edit when another queued change synced first', async () => {
    await save({ person_name: 'Office Name' }, { source: 'office' });
    await save({ notes: 'Queued first' });
    expect(await save({ person_name: 'Phone Name' })).toMatchObject({ person_name: 'Office Name' });
    expect(await conflicts()).toHaveLength(1);
  });

  it('records no conflict when both sides typed the same thing', async () => {
    await save({ notes: 'Same' }, { source: 'office' });
    await save({ notes: 'Same' });
    expect(await conflicts()).toEqual([]);
  });

  it('treats an edit made outside the function as the office', async () => {
    await runAs(pg, USER_A, `update public.conversations set person_name = 'Dashboard'`);
    expect(await save({ person_name: 'Phone' })).toMatchObject({ person_name: 'Dashboard' });
  });
});
