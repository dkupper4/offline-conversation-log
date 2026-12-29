import type { BrowserContext } from '@playwright/test';

/** Keeps tests that don't need the server from creating users in the live project. */
export async function blockSupabase(context: BrowserContext) {
  await context.route('**/*.supabase.co/**', (route) => route.abort());
}
