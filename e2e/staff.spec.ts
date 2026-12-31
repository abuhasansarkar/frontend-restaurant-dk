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
  '/marketing/offers',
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

  test('says which restaurant and role this is at every width, and switches restaurant', async ({ page }) => {
    await page.goto(M);
    const workplace = page.getByRole('banner').getByTestId('workplace');
    for (const width of [1280, 900, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(workplace).toBeVisible();
      await expect(workplace).toContainText('Demo Pizzeria');
      await expect(workplace).toContainText('Ejer');
    }
    await workplace.click();
    // In the small demo data (CI) as well as the full one.
    await page.getByRole('menuitem', { name: /Demo Burger/ }).click();
    await expect(workplace).toContainText('Demo Burger');
    await expect(page).not.toHaveURL(new RegExp(DEMO.restaurantId));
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

  test('names every restaurant the driver drives for', async ({ page }) => {
    await page.goto('/delivery');
    const workplace = page.getByRole('banner').getByTestId('workplace');
    await expect(workplace).toContainText('Demo Pizzeria');
    await expect(workplace).toContainText('Demo Burger');
    await expect(workplace).toContainText('Chauffør');
  });

  for (const path of ['/delivery', '/delivery/shift', '/delivery/history']) {
    test(`accessible: ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      await expectAccessible(page);
    });
  }
});
