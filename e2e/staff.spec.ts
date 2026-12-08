import { expect, test } from '@playwright/test';
import { AUTH, DEMO, expectAccessible } from './helpers';

const M = `/merchant/${DEMO.restaurantId}`;
const MERCHANT_PAGES = [
  '',
  '/orders',
  '/orders/history',
  '/menu',
  '/menu/modifiers',
  '/menu/combos',
  '/menu/import',
  '/deliveries',
  '/deliveries/drivers',
  '/deliveries/cash',
  '/marketing/coupons',
  '/reviews',
  '/reports',
  '/payments',
  '/payments/terminal',
  '/payments/refunds',
  '/payments/statements',
  '/staff',
  '/activity',
  '/settings',
  '/settings/profile',
  '/settings/hours',
  '/settings/delivery-zones',
  '/settings/pickup',
  '/settings/devices',
  '/settings/business',
  '/settings/notifications',
];

test.describe('merchant (owner)', () => {
  test.use({ storageState: AUTH('owner') });

  test('live board shows the order columns', async ({ page }) => {
    await page.goto(`${M}/orders`);
    await expect(page.locator('#col-new')).toBeAttached();
  });

  for (const s of MERCHANT_PAGES) {
    test(`accessible: ${s || '/'}`, async ({ page }) => {
      await page.goto(M + s);
      await expect(page.locator('main')).toBeVisible();
      await expectAccessible(page);
    });
  }

  test('accessible: kitchen display', async ({ page }) => {
    await page.goto(`/kitchen/${DEMO.restaurantId}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectAccessible(page);
  });
});

test.describe('driver app', () => {
  test.use({ storageState: AUTH('driver'), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const path of ['/delivery', '/delivery/shift', '/delivery/history']) {
    test(`accessible: ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      await expectAccessible(page);
    });
  }
});
