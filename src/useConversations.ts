import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { Conflict, Conversation, SyncStatus } from './types';

export interface Loaded {
  conversations: Conversation[];
  /** Entries with no status here are synced. */
  statuses: Map<string, SyncStatus>;
  /** Conflicts for each entry, newest first. */
  conflicts: Map<string, Conflict[]>;
  /** Entries with a change the server refused. */
  refused: Set<string>;
  failed: boolean;
}

/** Reads the list from IndexedDB and re-reads it whenever the data changes. */
export function useConversations(): Loaded | undefined {
  return useLiveQuery(async () => {
    try {
      const [conversations, changes, allConflicts] = await Promise.all([
        db.conversations.toArray(),
        db.outbox.toArray(),
        db.conflicts.toArray(),
      ]);
      conversations.sort(
        (a, b) =>
          b.met_on.localeCompare(a.met_on) || a.person_name.localeCompare(b.person_name),
      );
      const statuses = new Map<string, SyncStatus>();
      const conflicts = new Map<string, Conflict[]>();
      const refused = new Set<string>();

      allConflicts.sort((a, b) => b.created_at.localeCompare(a.created_at));
      for (const conflict of allConflicts) {
        const id = conflict.conversation_id;
        conflicts.set(id, [...(conflicts.get(id) ?? []), conflict]);
        if (!conflict.reviewed) statuses.set(id, 'needsLook');
      }
      // Unsent work matters most, so "waiting" replaces an older "needs a look".
      for (const change of changes) statuses.set(change.conversation_id, 'waiting');
      for (const change of changes) {
        if (!change.rejected) continue;
        refused.add(change.conversation_id);
        statuses.set(change.conversation_id, 'needsLook');
      }
      return {
        conversations,
        statuses,
        conflicts,
        refused,
        failed: false,
      };
    } catch (cause) {
      console.error(cause);
      return {
        conversations: [],
        statuses: new Map<string, SyncStatus>(),
        conflicts: new Map<string, Conflict[]>(),
        refused: new Set<string>(),
        failed: true,
      };
    }
  }, []);
}
