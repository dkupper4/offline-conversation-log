import type { ConversationFields } from '../types';
import { createSupabaseApi } from './supabaseApi';
import { syncOnce } from './syncOnce';
import { createSyncWorker } from './worker';
import { isWorkingOffline } from './workOffline';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const api = url && key ? createSupabaseApi(url, key) : undefined;

/** Call after a save. Safe to call at any time, online or not. */
export const requestSync = createSyncWorker(async () => {
  if (!api || isWorkingOffline()) return;
  // The lock stops two open tabs from sending the same queue at once.
  if (navigator.locks) await navigator.locks.request('sync', () => syncOnce(api));
  else await syncOnce(api);
});

/** Demo only. Works even while the phone side is acting offline. */
export async function editFromOffice(
  id: string,
  fields: Partial<ConversationFields>,
): Promise<void> {
  if (!api) throw new Error('No Supabase settings found');
  await api.editFromOffice(id, fields);
  void requestSync();
}

/**
 * Syncs when the app opens, comes back to the foreground, or regains a connection.
 * The browser's "online" event is only a hint to try now. Success is judged by the
 * server's reply, and retries cover the times the hint is wrong.
 */
export function startSync(): void {
  if (!api) console.warn('No Supabase settings found, so entries will stay on this phone');
  window.addEventListener('online', () => void requestSync());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void requestSync();
  });
  void requestSync();
}
