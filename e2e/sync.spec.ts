import { expect, test, type Page } from '@playwright/test';
import { loadEnv, preview, type PreviewServer } from 'vite';

// Runs against the real Supabase project in .env.local. Each test leaves one
// anonymous user and a few made-up entries there.
const PORT = 4197;
const { VITE_SUPABASE_URL: API, VITE_SUPABASE_PUBLISHABLE_KEY: KEY } = loadEnv('', '.', 'VITE_');
const WAITING = 'Saved on this phone, waiting to sync';
let server: PreviewServer;

test.use({ channel: 'chrome', viewport: { width: 360, height: 740 } });
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  server = await preview({ preview: { port: PORT, strictPort: true } });
});
test.afterAll(() => server.close());

async function open(page: Page) {
  await page.goto(`http://localhost:${PORT}/`);
  await expect(page.getByText('Ready to work offline')).toBeVisible();
}

async function log(page: Page, name: string) {
  await page.getByRole('button', { name: 'Log a conversation' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
}

/** Asks the server directly, as the same user the app signed in as. */
async function onServer(page: Page, table: string) {
  const token = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.endsWith('-auth-token'))!;
    return JSON.parse(localStorage.getItem(key)!).access_token as string;
  });
  const reply = await fetch(`${API}/rest/v1/${table}?select=*`, {
    headers: { apikey: KEY!, Authorization: `Bearer ${token}` },
  });
  expect(reply.ok).toBe(true);
  return (await reply.json()) as { person_name: string; version: number }[];
}

test('three offline entries sync by themselves, exactly once', async ({ page, context }) => {
  await open(page);
  await context.setOffline(true);
  for (const name of ['Ana Example', 'Ben Sample', 'Cam Test']) await log(page, name);
  await expect(page.getByText(WAITING)).toHaveCount(3);

  await context.setOffline(false);
  await expect(page.getByText('Synced', { exact: true })).toHaveCount(3, { timeout: 15_000 });

  const names = (await onServer(page, 'conversations')).map((row) => row.person_name).sort();
  expect(names).toEqual(['Ana Example', 'Ben Sample', 'Cam Test']);
});

test('a reply lost after the server saved causes a retry, not a duplicate', async ({ page }) => {
  const changeIds: string[] = [];
  await page.route('**/rpc/save_change', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    changeIds.push(route.request().postDataJSON().p_change_id);
    if (changeIds.length > 1) return route.continue();
    const reply = await route.fetch(); // The server receives and saves it...
    expect(reply.ok()).toBe(true);
    await route.abort('connectionreset'); // ...but the phone never finds out.
  });

  await open(page);
  await log(page, 'Dana Example');
  await expect(page.getByText(WAITING)).toBeVisible();
  await expect(page.getByText('Synced', { exact: true })).toBeVisible({ timeout: 15_000 });

  expect(changeIds).toHaveLength(2);
  expect(changeIds[0]).toBe(changeIds[1]);
  expect(await onServer(page, 'conversations')).toMatchObject([{ version: 1 }]);
  expect(await onServer(page, 'applied_changes')).toHaveLength(1);
});
