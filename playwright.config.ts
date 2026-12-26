import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

if (!process.env.CI && existsSync('.env')) loadEnvFile('.env');

/**
 * End-to-end tests against a running backend with the dev seed loaded
 * (`cd backend && npm run db:seed:dev -- --reset`). The frontend is started by Playwright, or an
 * already running `npm run dev` on the same port is reused.
 *
 * Logins are rate limited (10 per 15 min per account; admin TOTP 10 per 15 min per IP), so the
 * `setup` project signs every account in once and the specs reuse the saved sessions.
 *
 * Local Windows/macOS without downloaded browsers: `PW_CHANNEL=msedge npm run test:e2e`.
 */
const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  globalSetup: './e2e/resolve-restaurant.ts',
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: BASE_URL,
    locale: 'da-DK',
    timezoneId: 'Europe/Copenhagen',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    channel: process.env.PW_CHANNEL || undefined,
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined }, dependencies: ['setup'] },
  ],
  webServer: {
    command: process.env.CI ? 'npm run start' : 'npm run dev -- --hostname localhost',
    env: { PORT: new URL(BASE_URL).port || '3000' },
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
