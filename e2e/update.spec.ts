import { chromium, expect, test } from '@playwright/test';
import { build, preview } from 'vite';
import { blockSupabase } from './helpers';

const PORT = 4198;

test('a new version waits until the form is closed, then updates on request', async ({}, info) => {
  const outDir = info.outputPath('site');
  const buildVersion = (version: string) =>
    build({
      logLevel: 'error',
      build: { outDir, emptyOutDir: true },
      plugins: [
        {
          name: 'test-version',
          transformIndexHtml: (html) => html.replace('<body>', `<body data-version="${version}">`),
        },
      ],
    });

  await buildVersion('one');
  const server = await preview({ build: { outDir }, preview: { port: PORT, strictPort: true } });
  const context = await chromium.launchPersistentContext(info.outputPath('profile'), {
    channel: 'chrome',
  });
  await blockSupabase(context);
  try {
    const page = await context.newPage();
    await page.goto(`http://localhost:${PORT}/`);
    await expect(page.getByText('Ready to work offline')).toBeVisible();
    // From the second visit on, the installed version runs the page, so a new
    // version has to wait its turn.
    await page.reload();

    await page.getByRole('button', { name: 'Log a conversation' }).click();
    await page.getByLabel('Name').fill('Half-typed Example');

    await buildVersion('two');
    const waiting = await page.evaluate(async () => {
      const registration = (await navigator.serviceWorker.getRegistration())!;
      await registration.update();
      const worker = registration.installing ?? registration.waiting!;
      while (worker.state === 'installing') await new Promise((r) => setTimeout(r, 50));
      return registration.waiting !== null;
    });
    expect(waiting).toBe(true);
    await expect(page.getByLabel('Name')).toHaveValue('Half-typed Example');
    await expect(page.getByRole('button', { name: 'Update' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('listitem')).toHaveCount(1);
    await page.getByRole('button', { name: 'Update' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-version', 'two');
    await expect(page.getByText('Half-typed Example')).toBeVisible();
  } finally {
    await context.close();
    await server.close();
  }
});
