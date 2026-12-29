import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { db } from '../../src/db';
import { createConversation, editConversation } from '../../src/saveConversation';
import { isRejection, RejectedError, type SyncApi } from '../../src/sync/api';
import { syncOnce } from '../../src/sync/syncOnce';
import type { Conversation, ConversationFields } from '../../src/types';
import { createTestDb, runAs, USER_A } from './testDb';

// The phone's real sync code talking to the real database function, with a
// connection these tests can break on purpose.
let pg: PGlite;
let signIns: number;
let dropReplies: number;
let offline: boolean;

const input = (name: string): ConversationFields => ({
  person_name: name,
  met_on: '2027-01-05',
  notes: 'First',
  follow_up: '',
  follow_up_on: null,
});

async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  if (offline) throw new Error('No connection');
  try {
    // Reply as JSON, so dates arrive as text the way they do from Supabase.
    const rows = await runAs<{ row: T }>(pg, USER_A, `select to_jsonb(r) as row from (${sql}) r`, params);
    return rows.map(({ row }) => row);
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    throw isRejection(code) ? new RejectedError(message) : error;
  }
}

const saveSql = 'select * from public.save_change($1, $2, $3, $4, $5)';
const api: SyncApi = {
  hasAccount: async () => signIns > 0,
  signIn: async () => {
    if (offline) throw new Error('No connection');
    signIns += 1;
  },
  async saveChange(change) {
    const [saved] = await query<Conversation>(saveSql, [
      change.change_id,
      change.conversation_id,
      change.base_version,
      JSON.stringify(change.fields),
      'phone',
    ]);
    if (dropReplies > 0) {
      dropReplies -= 1;
      throw new Error('Connection lost before the reply arrived');
    }
    return saved!;
  },
  listVersions: () => query('select id, version from public.conversations'),
  fetchEntries: (ids) =>
    query('select * from public.conversations where id = any($1::uuid[])', [ids]),
};

const officeEdit = (id: string, fields: object) =>
  query(saveSql, [randomUUID(), id, 1, JSON.stringify(fields), 'office']);
const onServer = () => query<Conversation>('select * from public.conversations order by person_name');
const onPhone = async (id: string) => (await db.conversations.get(id))!;

beforeAll(async () => {
  pg = await createTestDb();
});
afterAll(() => pg.close());
beforeEach(async () => {
  await pg.exec('truncate public.conversations, public.applied_changes, public.conflicts');
  await db.conversations.clear();
  await db.outbox.clear();
  signIns = 0;
  dropReplies = 0;
  offline = false;
});

it('sends three offline entries exactly once', async () => {
  offline = true;
  for (const name of ['Ana', 'Ben', 'Cam']) await createConversation(input(name));
  await expect(syncOnce(api)).rejects.toThrow('No connection');
  expect(await db.outbox.count()).toBe(3);

  offline = false;
  await syncOnce(api);
  await syncOnce(api);
  expect((await onServer()).map((row) => row.person_name)).toEqual(['Ana', 'Ben', 'Cam']);
  expect(await db.outbox.count()).toBe(0);
  for (const entry of await db.conversations.toArray()) {
    expect(entry).toMatchObject({ version: 1, owner_id: USER_A, met_on: '2027-01-05' });
  }
});

it('makes no duplicate when the reply is lost after the server saved', async () => {
  const id = await createConversation(input('Ana'));
  dropReplies = 1;
  await expect(syncOnce(api)).rejects.toThrow('Connection lost');
  expect(await onServer()).toHaveLength(1);
  expect(await db.outbox.count()).toBe(1);

  await syncOnce(api);
  expect(await onServer()).toMatchObject([{ id, version: 1 }]);
  expect(await db.outbox.count()).toBe(0);
});

it('sends several edits to one entry in order', async () => {
  const id = await createConversation(input('Ana'));
  await editConversation(await onPhone(id), { ...input('Ana'), notes: 'Second' });
  await editConversation(await onPhone(id), { ...input('Ana'), notes: 'Third' });
  await syncOnce(api);
  expect(await onServer()).toMatchObject([{ notes: 'Third', version: 3 }]);
  expect(await onPhone(id)).toMatchObject({ notes: 'Third', version: 3 });
});

it('keeps both sides’ edits when they changed different fields', async () => {
  const id = await createConversation(input('Ana'));
  await syncOnce(api);
  await officeEdit(id, { person_name: 'Ana Corrected' });
  await editConversation(await onPhone(id), { ...input('Ana'), notes: 'From phone' });
  await syncOnce(api);
  const merged = { person_name: 'Ana Corrected', notes: 'From phone' };
  expect(await onServer()).toMatchObject([merged]);
  expect(await onPhone(id)).toMatchObject(merged);
});

it('collects an office edit when the phone has nothing to send', async () => {
  const id = await createConversation(input('Ana'));
  await syncOnce(api);
  await officeEdit(id, { person_name: 'Ana Corrected' });
  await syncOnce(api);
  expect(await onPhone(id)).toMatchObject({ person_name: 'Ana Corrected', version: 2 });
});

it('keeps an edit saved while an earlier one was being sent', async () => {
  const id = await createConversation(input('Ana'));
  let edited = false;
  await syncOnce({
    ...api,
    async saveChange(change) {
      const saved = await api.saveChange(change);
      if (!edited) {
        edited = true;
        await editConversation(await onPhone(id), { ...input('Ana'), notes: 'Typed mid-send' });
      }
      return saved;
    },
  });
  expect(await onPhone(id)).toMatchObject({ notes: 'Typed mid-send', version: 2 });
  expect(await onServer()).toMatchObject([{ notes: 'Typed mid-send' }]);
});

it('flags an entry the server refuses, keeps it, and still sends the others', async () => {
  const bad = await createConversation(input('Ana'));
  await db.outbox.toCollection().modify({ fields: { ...input('Ana'), notes: 'x'.repeat(4001) } });
  await editConversation(await onPhone(bad), { ...input('Ana'), follow_up: 'Later edit' });
  await createConversation(input('Ben'));

  await syncOnce(api);
  expect(await onServer()).toMatchObject([{ person_name: 'Ben' }]);
  const kept = await db.outbox.orderBy('seq').toArray();
  expect(kept).toHaveLength(2);
  expect(kept[0]!.rejected).toContain('check constraint');
  expect(await onPhone(bad)).toMatchObject({ follow_up: 'Later edit' });
});

it('creates no account for someone who only looks around', async () => {
  await syncOnce(api);
  expect(signIns).toBe(0);
});
