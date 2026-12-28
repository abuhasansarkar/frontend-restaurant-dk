import { expect, test } from '@playwright/test';
import { AUTH, DEMO, expectAccessible } from './helpers';

const ADMIN_PAGES = [
  '/admin',
  '/admin/search?q=demo',
  '/admin/applications',
  '/admin/merchants',
  '/admin/restaurants',
  `/admin/restaurants/${DEMO.restaurantId}`,
  '/admin/terminals',
  '/admin/menu-import',
  '/admin/orders',
  '/admin/customers',
  '/admin/complaints',
  '/admin/reviews',
  '/admin/support-sessions',
  '/admin/catalog',
  '/admin/service-areas',
  '/admin/admins',
  '/admin/settings',
  '/admin/templates',
  '/admin/audit',
  '/admin/exports/dac7',
  '/admin/system',
  '/admin/payments',
  '/admin/fees',
];

test.describe('super admin', () => {
  test.use({ storageState: AUTH('super') });

  test('dashboard and full navigation', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByText('I dag (driftsdag fra kl. 04.00)')).toBeVisible();
    const nav = page.getByRole('navigation').first();
    for (const item of ['Ansøgninger', 'Admin-brugere', 'Indstillinger']) await expect(nav.getByText(item)).toBeVisible();
  });

  for (const path of ADMIN_PAGES) {
    test(`accessible: ${path.replace(DEMO.restaurantId, ':restaurantId')}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      await expectAccessible(page);
    });
  }
});

test.describe('support admin', () => {
  test.use({ storageState: AUTH('support') });

  test('sees a limited menu', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByText('I dag (driftsdag fra kl. 04.00)')).toBeVisible();
    await expect(page.getByText('Klager').first()).toBeVisible();
    await expect(page.getByText('Admin-brugere')).toHaveCount(0);
    await expect(page.getByText('Ansøgninger')).toHaveCount(0);
  });

  test('works in a restaurant as support, then ends the session (F21)', async ({ page }) => {
    await page.goto(`/admin/restaurants/${DEMO.restaurantId}`);
    await page.getByRole('button', { name: 'Start supportsession' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox').fill('E2E: hjælp med menuen efter aftale med ejeren');
    await dialog.getByRole('button', { name: 'Start supportsession' }).click();

    await expect(page).toHaveURL(new RegExp(`/merchant/${DEMO.restaurantId}$`));
    const banner = page.getByRole('status').filter({ hasText: 'Supportsession hos' });
    await expect(page.getByRole('banner').getByTestId('workplace')).toContainText('Support · midlertidig adgang');
    await expect(banner).toBeVisible();
    // Only the screens the session allows: menu yes, staff and payments no.
    const nav = page.getByRole('navigation', { name: 'Menu' }).first();
    await expect(nav.getByRole('link', { name: 'Personale' })).toHaveCount(0);
    await nav.getByRole('link', { name: 'Menu', exact: true }).click();
    await expect(page.getByText('Margherita').first()).toBeVisible();
    await expect(banner).toBeVisible();

    await banner.getByRole('button', { name: 'Afslut' }).click();
    await expect(page).toHaveURL(/\/admin\/support-sessions$/);
    await page.goto(`/merchant/${DEMO.restaurantId}`);
    await expect(page.getByText('Ingen adgang')).toBeVisible();
  });

  for (const path of ['/admin/settings', '/admin/applications', '/admin/admins']) {
    test(`is refused ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByText('Ingen adgang')).toBeVisible();
    });
  }
});
