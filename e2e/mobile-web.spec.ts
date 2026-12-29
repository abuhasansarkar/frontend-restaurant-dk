import { expect, test } from '@playwright/test';
import { AUTH, expectAccessible, setDemoAddress, DEMO } from './helpers';

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, reducedMotion: 'reduce' });
for (const path of ['/cart', '/en/cart', '/r/' + DEMO.restaurantSlug, '/en/checkout']) {
  test('narrow screen and keyboard ' + path, async ({ page }) => {
    await setDemoAddress(page);
    await page.goto(path);
    await expectAccessible(page);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
}
for (const [who, path] of [
  ['customer', '/account/profile'],
  ['customer', '/account/rewards'],
  ['owner', '/merchant/:rid/reports'],
  ['owner', '/merchant/:rid/marketing/loyalty'],
] as const) {
  test(`narrow screen, signed in ${path}`, async ({ browser }, info) => {
    const context = await browser.newContext({
      storageState: AUTH(who),
      baseURL: String(info.project.use.baseURL),
      viewport: { width: 375, height: 812 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(path.replace(':rid', DEMO.restaurantId));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectAccessible(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await context.storageState({ path: AUTH(who) });
    await context.close();
  });
}
test('signed app associations are served as JSON without a locale redirect', async ({ request }) => {
  for (const name of ['assetlinks.json', 'apple-app-site-association']) {
    const r = await request.get('/.well-known/' + name, { maxRedirects: 0 });
    expect(r.status()).toBe(200);
    expect(r.headers()['content-type']).toContain('application/json');
    expect(await r.json()).toBeDefined();
  }
});
