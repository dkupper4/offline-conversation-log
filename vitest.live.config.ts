import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// Tests that talk to the real Supabase project named in .env.local.
export default defineConfig({
  test: {
    include: ['supabase/live/**/*.test.ts'],
    env: loadEnv('', process.cwd(), 'VITE_'),
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
