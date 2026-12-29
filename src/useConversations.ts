import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { Conversation, SyncStatus } from './types';

interface Loaded {
  conversations: Conversation[];
  /** Entries with no status here have nothing left to send. */
  unsent: Map<string, SyncStatus>;
  failed: boolean;
}

/** Reads the list from IndexedDB and re-reads it whenever the data changes. */
export function useConversations(): Loaded | undefined {
  return useLiveQuery(async () => {
    try {
      const [conversations, changes] = await Promise.all([
        db.conversations.toArray(),
        db.outbox.toArray(),
      ]);
      conversations.sort(
        (a, b) =>
          b.met_on.localeCompare(a.met_on) || a.person_name.localeCompare(b.person_name),
      );
      const unsent = new Map<string, SyncStatus>();
      for (const { conversation_id: id, rejected } of changes) {
        if (rejected) unsent.set(id, 'needsLook');
        else if (!unsent.has(id)) unsent.set(id, 'waiting');
      }
      return {
        conversations,
        unsent,
        failed: false,
      };
    } catch (cause) {
      console.error(cause);
      return { conversations: [], unsent: new Map<string, SyncStatus>(), failed: true };
    }
  }, []);
}
