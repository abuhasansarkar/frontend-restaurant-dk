import { test } from '@playwright/test';
import { AUTH, expectAccessible } from './helpers';

test.use({ storageState: AUTH('customer') });

test.describe('customer account pages are accessible', () => {
  for (const path of [
    '/account',
    '/account/profile',
    '/account/addresses',
    '/account/orders',
    '/account/favourites',
    '/account/notifications',
    '/account/privacy',
    '/checkout',
  ]) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expectAccessible(page);
    });
  }
});
