import { defineConfig } from '@playwright/test';

// The offline test starts and stops its own server and browser.
export default defineConfig({ testDir: 'e2e', timeout: 30_000, use: { actionTimeout: 5_000 } });
