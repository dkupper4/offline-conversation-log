import AxeBuilder from '@axe-core/playwright';
import { expect, type BrowserContext, type Page } from '@playwright/test';

/** Keeps tests that don't need the server from creating users in the live project. */
export async function blockSupabase(context: BrowserContext) {
  await context.route('**/*.supabase.co/**', (route) => route.abort());
}

/** Checks contrast and labels, that nothing runs off a small phone, and tap sizes. */
export async function checkScreen(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);

  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);

  const targets = page.locator(
    'button, select, summary, textarea, input:not([type=checkbox]), label.switch',
  );
  for (const target of await targets.filter({ visible: true }).all()) {
    const box = (await target.boundingBox())!;
    expect(box.height, await target.innerText()).toBeGreaterThanOrEqual(44);
  }
}
