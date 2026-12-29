import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    // A zone behind UTC, so tests catch evening dates rolling over to tomorrow.
    env: { TZ: 'America/New_York' },
    setupFiles: ['fake-indexeddb/auto'],
  },
});
