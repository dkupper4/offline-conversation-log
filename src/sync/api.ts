import type { Conflict, Conversation, ConversationFields, OutboxChange } from '../types';

export interface SavedChange {
  entry: Conversation;
  conflicts: Conflict[];
}

/** Demo only: changes an entry on the server as if a staff member did it. */
export interface OfficeApi {
  editFromOffice(id: string, fields: Partial<ConversationFields>): Promise<void>;
}

/** What the sync code needs from a server. Tests supply their own version. */
export interface SyncApi {
  /** True once this phone has an account on the server. */
  hasAccount(): Promise<boolean>;
  /** Signs in, creating an anonymous account if there isn't one. */
  signIn(): Promise<void>;
  /** Sends one change. Returns the entry as the server now has it, and its conflicts. */
  saveChange(change: OutboxChange): Promise<SavedChange>;
  listVersions(): Promise<{ id: string; version: number }[]>;
  fetchEntries(ids: string[]): Promise<Conversation[]>;
}

/**
 * The server understood the change and refused it, so sending it again right away
 * won't help. Any other error is treated as a connection problem and retried.
 */
export class RejectedError extends Error {
  override name = 'RejectedError';
}

/** Postgres errors about the data itself: bad values, broken limits, missing entry. */
export function isRejection(code: string | undefined): boolean {
  return /^(22|23|P0)/.test(code ?? '');
}
