import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Conversation, OutboxChange } from './types';

class ConversationDb extends Dexie {
  conversations!: EntityTable<Conversation, 'id'>;
  outbox!: Table<OutboxChange, number>;

  constructor() {
    super('offline-conversation-log');
    // Only indexed fields are listed here. "&" means unique, "++" auto-numbered.
    this.version(1).stores({
      conversations: 'id, met_on',
      outbox: '++seq, &change_id, conversation_id',
    });
  }
}

export const db = new ConversationDb();
