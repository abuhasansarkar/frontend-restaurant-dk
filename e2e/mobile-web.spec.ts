import { expect, test } from '@playwright/test';
import { expectAccessible, setDemoAddress, DEMO } from './helpers';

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
test('signed app associations are served as JSON without a locale redirect', async ({ request }) => {
  for (const name of ['assetlinks.json', 'apple-app-site-association']) {
    const r = await request.get('/.well-known/' + name, { maxRedirects: 0 });
    expect(r.status()).toBe(200);
    expect(r.headers()['content-type']).toContain('application/json');
    expect(await r.json()).toBeDefined();
  }
});
