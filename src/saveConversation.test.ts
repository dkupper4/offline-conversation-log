import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDate } from './dates';
import { db } from './db';
import { createConversation, editConversation } from './saveConversation';
import type { ConversationFields } from './types';

const input: ConversationFields = {
  person_name: 'Test Person',
  met_on: '2027-01-05',
  notes: 'Talked about the well',
  follow_up: '',
  follow_up_on: null,
};
const DUPLICATE = '00000000-0000-4000-8000-000000000000';

/** Makes the next outbox write fail in the database, on its unique change_id. */
async function breakNextOutboxWrite() {
  await db.outbox.add({ change_id: DUPLICATE, conversation_id: 'x', base_version: 0, fields: {} });
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(DUPLICATE);
}

async function createAndLoad() {
  const id = await createConversation(input);
  return (await db.conversations.get(id))!;
}

beforeEach(async () => {
  await db.conversations.clear();
  await db.outbox.clear();
});
afterEach(() => vi.restoreAllMocks());

describe('createConversation', () => {
  it('saves the entry and one pending change', async () => {
    const saved = await createAndLoad();
    expect(saved).toMatchObject({ ...input, owner_id: null, version: 0 });
    expect(await db.outbox.toArray()).toMatchObject([
      { conversation_id: saved.id, base_version: 0, fields: input },
    ]);
  });

  it('saves nothing if the pending change cannot be written', async () => {
    await breakNextOutboxWrite();
    await expect(createConversation(input)).rejects.toThrow();
    expect(await db.conversations.count()).toBe(0);
  });

  it('rejects a blank name', async () => {
    await expect(createConversation({ ...input, person_name: '  ' })).rejects.toThrow();
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('editConversation', () => {
  it('queues only the fields that changed, after earlier changes', async () => {
    const saved = await createAndLoad();
    await editConversation(saved, { ...input, notes: 'New notes' });
    const queue = await db.outbox.orderBy('seq').toArray();
    expect(queue).toHaveLength(2);
    expect(queue[1]!.fields).toEqual({ notes: 'New notes' });
  });

  it('queues nothing when nothing changed', async () => {
    await editConversation(await createAndLoad(), input);
    expect(await db.outbox.count()).toBe(1);
  });

  it('keeps the old entry if the pending change cannot be written', async () => {
    const saved = await createAndLoad();
    await breakNextOutboxWrite();
    await expect(editConversation(saved, { ...input, notes: 'New' })).rejects.toThrow();
    expect((await db.conversations.get(saved.id))!.notes).toBe(input.notes);
  });

  it('keeps a change that arrived while the form was open', async () => {
    const opened = await createAndLoad();
    await db.conversations.update(opened.id, { person_name: 'Corrected Name', version: 2 });
    await editConversation(opened, { ...input, notes: 'New notes' });
    expect(await db.conversations.get(opened.id)).toMatchObject({
      person_name: 'Corrected Name',
      notes: 'New notes',
    });
    expect((await db.outbox.toCollection().last())!.base_version).toBe(0);
  });
});

it('uses the local date late in the evening, not the UTC date', () => {
  const lateEvening = new Date(2027, 0, 5, 23, 30);
  expect(lateEvening.toISOString()).toContain('2027-01-06');
  expect(localDate(lateEvening)).toBe('2027-01-05');
});
