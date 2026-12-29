import { createClient } from '@supabase/supabase-js';
import type { Conflict, Conversation } from '../types';
import { isRejection, RejectedError, type OfficeApi, type SyncApi } from './api';

const COLUMNS = 'id, owner_id, version, person_name, met_on, notes, follow_up, follow_up_on';
const TIMEOUT_MS = 30_000;

/** Gives up on a stalled request, so one bad connection can't freeze syncing. */
const fetchWithTimeout: typeof fetch = (input, init) => {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(input, { ...init, signal });
};

function check(error: { message: string; code?: string } | null): void {
  if (!error) return;
  throw isRejection(error.code)
    ? new RejectedError(error.message, { cause: error })
    : new Error(error.message, { cause: error });
}

export function createSupabaseApi(url: string, publishableKey: string): SyncApi & OfficeApi {
  const supabase = createClient(url, publishableKey, {
    auth: { detectSessionInUrl: false },
    global: { fetch: fetchWithTimeout },
  });

  async function hasAccount() {
    const { data, error } = await supabase.auth.getSession();
    // An error here can mean "couldn't refresh the login while offline". Stop and
    // retry later. Signing in again would create a second user, who couldn't see
    // the first one's entries.
    check(error);
    return data.session !== null;
  }

  async function fetchConflicts(conversationId: string): Promise<Conflict[]> {
    const { data, error } = await supabase
      .from('conflicts')
      .select('id, conversation_id, field, kept_value, other_value, rule, created_at')
      .eq('conversation_id', conversationId);
    check(error);
    return data ?? [];
  }

  return {
    hasAccount,

    async signIn() {
      if (await hasAccount()) return;
      const { error } = await supabase.auth.signInAnonymously();
      check(error);
    },

    async saveChange(change) {
      const { data, error } = await supabase.rpc('save_change', {
        p_change_id: change.change_id,
        p_conversation_id: change.conversation_id,
        p_base_version: change.base_version,
        p_fields: change.fields,
      });
      check(error);
      const entry = data as Conversation;
      return { entry, conflicts: entry.version > 1 ? await fetchConflicts(entry.id) : [] };
    },

    async editFromOffice(id, fields) {
      const current = await supabase.from('conversations').select('version').eq('id', id).single();
      check(current.error);
      const { error } = await supabase.rpc('save_change', {
        p_change_id: crypto.randomUUID(),
        p_conversation_id: id,
        p_base_version: current.data!.version,
        p_fields: fields,
        p_source: 'office',
      });
      check(error);
    },

    async listVersions() {
      const { data, error } = await supabase.from('conversations').select('id, version');
      check(error);
      return data ?? [];
    },

    async fetchEntries(ids) {
      const { data, error } = await supabase.from('conversations').select(COLUMNS).in('id', ids);
      check(error);
      return data ?? [];
    },
  };
}
