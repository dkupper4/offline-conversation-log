import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Conflict, Conversation, OutboxChange } from './types';

class ConversationDb extends Dexie {
  conversations!: EntityTable<Conversation, 'id'>;
  outbox!: Table<OutboxChange, number>;
  conflicts!: EntityTable<Conflict, 'id'>;

  constructor() {
    // "strict" waits until a save is on disk. Chrome's default reports success a
    // little earlier, so a phone dying at that moment could lose the entry.
    super('offline-conversation-log', { chromeTransactionDurability: 'strict' });
    // Only indexed fields are listed here. "&" means unique, "++" auto-numbered.
    this.version(1).stores({
      conversations: 'id, met_on',
      outbox: '++seq, &change_id, conversation_id',
    });
    // Phones that already have version 1 keep their entries and gain this table.
    this.version(2).stores({ conflicts: 'id, conversation_id' });
  }
}

export const db = new ConversationDb();
