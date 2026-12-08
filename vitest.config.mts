import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/**
 * Unit tests: pure helpers, dictionaries, the status map and small client components.
 * Files run in Node by default; a component test opts into jsdom with `// @vitest-environment jsdom`.
 * End-to-end tests live in `e2e/` and run with Playwright, not Vitest.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    // `server-only` throws outside a React Server environment; server helpers are tested as plain functions.
    alias: { 'server-only': fileURLToPath(new URL('./test/server-only-stub.ts', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    env: { NEXT_PUBLIC_BRAND_NAME: 'Restaurant DK', NEXT_PUBLIC_SITE_URL: 'https://example.dk' },
  },
});
