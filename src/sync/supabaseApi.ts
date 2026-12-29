import { createClient } from '@supabase/supabase-js';
import type { Conversation } from '../types';
import { isRejection, RejectedError, type SyncApi } from './api';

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

export function createSupabaseApi(url: string, publishableKey: string): SyncApi {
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
      return data as Conversation;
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
