import { db } from '../db';
import type { Conversation, OutboxChange } from '../types';
import { RejectedError, type SavedChange, type SyncApi } from './api';

const FETCH_SIZE = 50;

/**
 * Sends every waiting change, then collects anything newer from the server.
 * Throws on a connection problem. Whatever wasn't confirmed is still in the
 * outbox, so running this again picks up where it stopped.
 */
export async function syncOnce(api: SyncApi): Promise<void> {
  if ((await db.outbox.count()) > 0) await api.signIn();
  else if (!(await api.hasAccount())) return;

  await sendChanges(api);
  await fetchNewer(api);
}

async function sendChanges(api: SyncApi): Promise<void> {
  const stuck = new Set<string>();
  let lastSeq = 0;
  let change: OutboxChange | undefined;

  // Ask for the next change each time, to include any saved while we were sending.
  while ((change = await db.outbox.where('seq').above(lastSeq).first())) {
    lastSeq = change.seq!;
    // Later edits to an entry must wait for its earlier ones.
    if (stuck.has(change.conversation_id)) continue;
    try {
      const saved = await api.saveChange(change);
      await confirmChange(change, saved);
    } catch (error) {
      if (!(error instanceof RejectedError)) throw error;
      // Keep the change on the phone, flag it, and carry on with other entries.
      stuck.add(change.conversation_id);
      await db.outbox.update(lastSeq, { rejected: error.message });
    }
  }
}

/**
 * Only now, with the server's confirmation in hand, does a change leave the outbox.
 * Its conflicts are stored in the same step, so an entry never says "Synced" first
 * and "Needs a look" a moment later.
 */
async function confirmChange(change: OutboxChange, saved: SavedChange): Promise<void> {
  await db.transaction('rw', db.conversations, db.outbox, db.conflicts, async () => {
    await db.outbox.delete(change.seq!);
    await storeFromServer(saved.entry);
    for (const conflict of saved.conflicts) {
      // Leave known ones alone, so reviewed conflicts stay reviewed.
      if (!(await db.conflicts.get(conflict.id))) await db.conflicts.add(conflict);
    }
  });
}

async function fetchNewer(api: SyncApi): Promise<void> {
  const local = new Map((await db.conversations.toArray()).map((entry) => [entry.id, entry.version]));
  const newer = (await api.listVersions())
    .filter(({ id, version }) => version > (local.get(id) ?? 0))
    .map(({ id }) => id);

  for (let start = 0; start < newer.length; start += FETCH_SIZE) {
    const entries = await api.fetchEntries(newer.slice(start, start + FETCH_SIZE));
    await db.transaction('rw', db.conversations, db.outbox, async () => {
      for (const entry of entries) await storeFromServer(entry);
    });
  }
}

/**
 * Replaces the phone's copy with the server's, unless edits to it are still
 * waiting. Overwriting then would hide those edits. It would also raise the
 * version, making the next edit look as if it was made with the office's change
 * in view. The last waiting change brings back the up-to-date entry anyway.
 */
async function storeFromServer(entry: Conversation): Promise<void> {
  if ((await db.outbox.where('conversation_id').equals(entry.id).count()) > 0) return;
  const local = await db.conversations.get(entry.id);
  if (local && local.version > entry.version) return;
  await db.conversations.put({
    id: entry.id,
    owner_id: entry.owner_id,
    version: entry.version,
    person_name: entry.person_name,
    met_on: entry.met_on,
    notes: entry.notes,
    follow_up: entry.follow_up,
    follow_up_on: entry.follow_up_on,
  });
}
