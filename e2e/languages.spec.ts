import { expect, test } from '@playwright/test';
import { preview, type PreviewServer } from 'vite';
import { en } from '../src/strings/en';
import { es } from '../src/strings/es';
import { ht } from '../src/strings/ht';
import { blockSupabase, checkScreen } from './helpers';

const PORT = 4196;
const URL = `http://localhost:${PORT}/`;
let server: PreviewServer;

// The narrowest phone we support.
test.use({ channel: 'chrome', viewport: { width: 320, height: 640 } });
test.beforeEach(({ context }) => blockSupabase(context));
test.beforeAll(async () => {
  server = await preview({ preview: { port: PORT, strictPort: true } });
});
test.afterAll(() => server.close());

test('every screen is readable and labeled in all three languages', async ({ page }, info) => {
  await page.goto(URL);
  for (const [code, t, date] of [
    ['en', en, 'Jan 5, 2027'],
    ['es', es, '5 ene 2027'],
    ['ht', ht, '5 janvye 2027'],
  ] as const) {
    await page.locator('header select').selectOption(code);
    await expect(page.locator('html')).toHaveAttribute('lang', code);
    if (code === 'en') await checkScreen(page); // The empty list.

    await page.getByRole('button', { name: t.add }).click();
    await expect(page.getByRole('heading', { name: t.newTitle })).toBeFocused();
    const name = page.getByLabel(t.fields.person_name, { exact: true });
    await page.getByRole('button', { name: t.save }).click();
    await expect(page.getByRole('alert')).toHaveText(t.nameRequired);
    await expect(name).toBeFocused();
    await checkScreen(page);

    await name.fill(`Example ${code}`);
    await page.getByLabel(t.fields.met_on, { exact: true }).fill('2027-01-05');
    await page.getByRole('button', { name: t.save }).click();
    await expect(page.getByRole('button', { name: t.add })).toBeFocused();
    const entry = page.getByRole('listitem').filter({ hasText: `Example ${code}` });
    await expect(entry).toContainText(date);
    await expect(entry).toContainText(t.status.waiting);

    await page.getByText(t.demoTools, { exact: true }).click();
    await page.getByLabel(t.workOffline).check();
    await checkScreen(page);
    await page.screenshot({ path: info.outputPath(`${code}.png`), fullPage: true });
    await page.getByLabel(t.workOffline).uncheck();
  }

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ht');
  await expect(page.getByText(ht.draftNotice)).toBeVisible();
});

test.describe('on a phone set to Spanish', () => {
  test.use({ locale: 'es-MX' });
  test('starts in Spanish', async ({ page }) => {
    await page.goto(URL);
    await expect(page.getByRole('heading', { name: es.appName })).toBeVisible();
  });
});
