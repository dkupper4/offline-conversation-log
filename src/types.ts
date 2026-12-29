/** The fields an organizer can edit. Dates are plain YYYY-MM-DD strings. */
export interface ConversationFields {
  person_name: string;
  met_on: string;
  notes: string;
  follow_up: string;
  follow_up_on: string | null;
}

export interface Conversation extends ConversationFields {
  id: string;
  /** null until the phone has signed in. */
  owner_id: string | null;
  /** The last server version this phone has seen. 0 means never synced. */
  version: number;
}

/** One saved edit, waiting to be sent to the server. */
export interface OutboxChange {
  /** Assigned by IndexedDB. Changes are sent in this order. */
  seq?: number;
  /** Lets the server recognize a retry. */
  change_id: string;
  conversation_id: string;
  /** The version the organizer was looking at when they made the edit. */
  base_version: number;
  /** Only the fields that changed. */
  fields: Partial<ConversationFields>;
  /** Why the server refused this change, if it did. */
  rejected?: string;
}

/** What an entry's label says about it. */
export type SyncStatus = 'waiting' | 'synced' | 'needsLook';

export const LIMITS = { person_name: 120, notes: 4000, follow_up: 500 } as const;
