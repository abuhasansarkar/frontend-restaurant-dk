import { expect, test } from '@playwright/test';
import { AUTH } from './helpers';

test.describe('browser push preferences', () => {
  test.use({ storageState: AUTH('customer') });
  test('checks server ownership, repairs missing local state and turns push off', async ({ page }) => {
    // Keep the real service worker, API and authentication. Stub the browser delivery service only.
    await page.route('**/api/v1/push/public-key', (r) => r.fulfill({ json: { publicKey: 'AQID' } }));
    await page.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
      Notification.requestPermission = async () => 'granted';
      const mock = {
        options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer },
        toJSON: () => ({
          endpoint: 'https://push.example.test/e2e/' + sessionStorage.getItem('push-test'),
          keys: { auth: 'a'.repeat(22), p256dh: 'B'.repeat(87) },
        }),
        unsubscribe: async () => {
          sessionStorage.removeItem('push-test');
          return true;
        },
      };
      Object.defineProperty(PushManager.prototype, 'getSubscription', { value: async () => (sessionStorage.getItem('push-test') ? mock : null) });
      Object.defineProperty(PushManager.prototype, 'subscribe', {
        value: async () => {
          sessionStorage.setItem('push-test', crypto.randomUUID());
          return mock;
        },
      });
    });
    await page.goto('/en/account/notifications');
    const toggle = page.getByRole('switch', { name: /Push notifications on this device/ });
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await toggle.click();
    await expect(toggle).toBeChecked();
    await page.evaluate(() => localStorage.removeItem('rdk.push.subscription.v1'));
    await page.reload();
    await expect(toggle).toBeChecked();
    await page.route('**/api/v1/me/push-subscriptions/status', (r) => r.fulfill({ json: { id: null } }), { times: 1 });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
    const deletion = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/push-subscriptions/'));
    await toggle.click();
    expect((await deletion).status()).toBe(204);
    await expect(toggle).not.toBeChecked();
  });
  test('denied permission never reports a successful subscription', async ({ page }) => {
    await page.route('**/api/v1/push/public-key', (r) => r.fulfill({ json: { publicKey: 'AQID' } }));
    await page.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'default' });
      Notification.requestPermission = async () => 'denied';
    });
    await page.goto('/en/account/notifications');
    await page.getByRole('switch', { name: /Push notifications on this device/ }).click();
    await expect(page.getByText(/You blocked notifications/)).toBeVisible();
    await expect(page.getByText('Push notifications are on.')).toHaveCount(0);
  });
});

test.describe('push monitoring', () => {
  test.use({ storageState: AUTH('super') });
  test('shows aggregate delivery states and admin push controls', async ({ page }) => {
    await page.goto('/en/admin/system');
    await expect(page.getByText(/Registered browsers:/)).toBeVisible();
    await page.route('**/api/v1/push/public-key', (r) => r.fulfill({ json: { publicKey: 'AQID' } }));
    // Headless Chromium blocks notifications from the start, and then there is no switch.
    await page.addInitScript(() => Object.defineProperty(Notification, 'permission', { get: () => 'default' }));
    await page.goto('/en/admin/templates');
    await expect(page.getByRole('switch', { name: /Push notifications on this device/ })).toBeVisible();
    await expect(page.getByText('order.delivered', { exact: true })).toBeVisible();
  });
});
