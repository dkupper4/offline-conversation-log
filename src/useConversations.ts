import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { Conversation } from './types';

interface Loaded {
  conversations: Conversation[];
  waitingIds: Set<string>;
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
      return {
        conversations,
        waitingIds: new Set(changes.map((change) => change.conversation_id)),
        failed: false,
      };
    } catch (cause) {
      console.error(cause);
      return { conversations: [], waitingIds: new Set<string>(), failed: true };
    }
  }, []);
}
