import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Ask before updating. Updating automatically reloads the page, which
      // would throw away a conversation someone is still typing.
      registerType: 'prompt',
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png}'] },
      manifest: {
        id: '/',
        name: 'Offline Conversation Log',
        short_name: 'Conversations',
        description: 'Log one-to-one conversations with or without a signal. An independent demo.',
        lang: 'en',
        display: 'standalone',
        theme_color: '#17242b',
        background_color: '#eef2f4',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'supabase/tests/**/*.test.ts'],
    // A zone behind UTC, so tests catch evening dates rolling over to tomorrow.
    env: { TZ: 'America/New_York' },
    setupFiles: ['fake-indexeddb/auto'],
  },
});
