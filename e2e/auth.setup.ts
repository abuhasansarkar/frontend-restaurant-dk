import { mkdirSync } from 'node:fs';
import { expect, test as setup, type Page } from '@playwright/test';
import { AUTH, DEMO, totp } from './helpers';

mkdirSync('e2e/.auth', { recursive: true });

async function signIn(page: Page, path: string, email: string) {
  await page.goto(path);
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(DEMO.password);
  await page.locator('form button[type=submit]').click();
}

for (const [who, email, path, lands] of [
  ['customer', 'customer@demo.test', '/login', /\/$/],
  ['owner', 'owner@demo.test', '/merchant/login', /\/merchant\/(?!login)[^/]+/],
  ['driver', 'driver@demo.test', '/delivery/login', /\/delivery$/],
] as const) {
  setup(`sign in ${who}`, async ({ page }) => {
    await signIn(page, path, email);
    await expect(page).toHaveURL(lands, { timeout: 30_000 });
    await page.context().storageState({ path: AUTH(who) });
  });
}

for (const who of ['super', 'support'] as const) {
  setup(`sign in ${who} admin`, async ({ page }) => {
    const { email, secret } = DEMO.admins[who];
    await signIn(page, '/admin/login', email);
    const code = page.locator('input[autocomplete=one-time-code]');
    // With DEV_SKIP_ADMIN_TOTP=true (local backend) the password alone opens the console.
    const step = await Promise.race([
      page.waitForURL(/\/admin$/, { timeout: 30_000 }).then(
        () => 'console' as const,
        () => 'timeout' as const,
      ),
      code
        .first()
        .waitFor({ timeout: 30_000 })
        .then(
          () => 'totp' as const,
          () => 'timeout' as const,
        ),
    ]);
    expect(step).not.toBe('timeout');
    if (step === 'console') {
      await page.context().storageState({ path: AUTH(who) });
      return;
    }
    await code.fill(totp(secret));
    // A code can't be reused in its 30 s window (another run may just have used it): retry with the next one.
    if (
      !(await page.waitForURL(/\/admin$/, { timeout: 8_000 }).then(
        () => true,
        () => false,
      ))
    ) {
      await page.waitForTimeout(31_000 - (Date.now() % 30_000));
      await code.fill(totp(secret));
      await expect(page).toHaveURL(/\/admin$/, { timeout: 15_000 });
    }
    await page.context().storageState({ path: AUTH(who) });
  });
}
