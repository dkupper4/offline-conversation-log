import { db } from './db';
import { LIMITS, type Conversation, type ConversationFields } from './types';

const FIELD_NAMES = ['person_name', 'met_on', 'notes', 'follow_up', 'follow_up_on'] as const;

function clean(input: ConversationFields): ConversationFields {
  const fields: ConversationFields = {
    person_name: input.person_name.trim(),
    met_on: input.met_on,
    notes: input.notes.trim(),
    follow_up: input.follow_up.trim(),
    follow_up_on: input.follow_up_on || null,
  };
  if (!fields.person_name || !fields.met_on) throw new Error('Name and date are required');
  for (const name of ['person_name', 'notes', 'follow_up'] as const) {
    if (fields[name].length > LIMITS[name]) throw new Error(`${name} is too long`);
  }
  return fields;
}

function changedFields(
  before: ConversationFields,
  after: ConversationFields,
): Partial<ConversationFields> {
  return Object.fromEntries(
    FIELD_NAMES.filter((name) => before[name] !== after[name]).map((name) => [name, after[name]]),
  );
}

/** Saves a new entry and its pending change together, or saves neither. */
export async function createConversation(input: ConversationFields): Promise<string> {
  const fields = clean(input);
  const id = crypto.randomUUID();
  await db.transaction('rw', db.conversations, db.outbox, async () => {
    await db.conversations.add({ id, owner_id: null, version: 0, ...fields });
    await db.outbox.add({
      change_id: crypto.randomUUID(),
      conversation_id: id,
      base_version: 0,
      fields,
    });
  });
  return id;
}

/**
 * Saves an edit and its pending change together, or saves neither.
 *
 * `original` is the entry as it looked when the form opened. Comparing with that,
 * not with what is stored now, keeps us from undoing a synced change that
 * arrived while the organizer was typing.
 */
export async function editConversation(
  original: Conversation,
  input: ConversationFields,
): Promise<void> {
  const fields = changedFields(original, clean(input));
  if (Object.keys(fields).length === 0) return;

  await db.transaction('rw', db.conversations, db.outbox, async () => {
    const updated = await db.conversations.update(original.id, fields);
    if (updated === 0 && !(await db.conversations.get(original.id))) {
      throw new Error('Entry not found');
    }
    await db.outbox.add({
      change_id: crypto.randomUUID(),
      conversation_id: original.id,
      base_version: original.version,
      fields,
    });
  });
}
