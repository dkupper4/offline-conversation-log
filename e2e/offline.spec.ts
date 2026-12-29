import { chromium, expect, test, type Page } from '@playwright/test';
import { preview } from 'vite';
import { blockSupabase } from './helpers';

const PORT = 4199;
const URL = `http://localhost:${PORT}/`;
const NAMES = ['Ana Example', 'Ben Sample', 'Cam Test'];

async function log(page: Page, name: string) {
  await page.getByRole('button', { name: 'Log a conversation' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toBeVisible();
}

test('saves offline and still has the entries after closing and reopening offline', async ({}, info) => {
  const profile = info.outputPath('profile');
  // Uses the Chrome already on this computer, with a separate empty profile.
  const open = async () => {
    const opened = await chromium.launchPersistentContext(profile, {
      channel: 'chrome',
      viewport: { width: 360, height: 740 },
    });
    await blockSupabase(opened);
    return opened;
  };

  const server = await preview({ preview: { port: PORT, strictPort: true } });
  let context = await open();
  try {
    let page = await context.newPage();
    await page.goto(URL);
    await expect(page.getByText('Ready to work offline')).toBeVisible();

    const devtools = await context.newCDPSession(page);
    const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);

    // Go offline for real: the server is gone and the browser has no network.
    await server.close();
    await context.setOffline(true);
    await expect(fetch(URL)).rejects.toThrow();

    await page.reload();
    for (const name of NAMES) await log(page, name);

    // Close the whole browser, then open the app again, still offline.
    await context.close();
    context = await open();
    await context.setOffline(true);
    page = await context.newPage();
    await page.goto(URL);

    await expect(page.getByRole('listitem')).toHaveCount(3);
    for (const name of NAMES) await expect(page.getByText(name)).toBeVisible();
    await expect(page.getByText('Saved on this phone, waiting to sync')).toHaveCount(3);

    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(360);
    await page.screenshot({ path: info.outputPath('reopened-offline.png') });
  } finally {
    await context.close();
    await server.close().catch(() => {});
  }
});
