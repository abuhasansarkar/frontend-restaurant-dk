import { expect, test, type Page } from '@playwright/test';
import { AUTH, DEMO } from './helpers';

/** An assigned task, shaped like `GET /delivery/tasks` (the list is stubbed so no live order is needed). */
const TASK = {
  id: '00000000-0000-4000-8000-00000000e2e1',
  status: 'assigned',
  version: 1,
  restaurant: { id: DEMO.restaurantId, name: 'Demo Pizzeria' },
  order: {
    id: '00000000-0000-4000-8000-00000000e2e2',
    orderNumber: 'DP-E2E1',
    status: 'ready',
    note: null,
    totalOre: 22700,
    estimatedReadyAt: '2026-12-08T12:00:00.000Z',
    estimatedDeliveryAt: '2026-12-08T12:20:00.000Z',
    scheduledFor: null,
    items: [{ name: 'Margherita', variant: 'Stor', qty: 2, options: ['Hvidløg'] }],
  },
  customer: { name: 'Kunde', phone: '+45 •• •• •• 20' },
  address: { street: 'Vesterbrogade', houseNo: '10', floor: '3', door: 'th', postcode: '1620', city: 'København V', instructions: null, darId: null },
  navigation: null,
  payment: { method: 'pay_on_delivery', status: 'unpaid', amountDueOre: 22700, collectionMethod: null, collectedDifferenceOre: null },
  assignedAt: '2026-12-08T11:50:00.000Z',
  acceptedAt: null,
  pickedUpAt: null,
  outForDeliveryAt: null,
  deliveredAt: null,
  failedAt: null,
  failReason: null,
  unassignedAt: null,
};

async function stubTaskList(page: Page) {
  await page.route(/\/api\/v1\/delivery\/tasks\?status=active/, (route) => route.fulfill({ json: { items: [TASK] } }));
}

test.describe('driver offline queue (08 §1)', () => {
  test.use({ storageState: AUTH('driver'), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('an action that loses the connection is saved, then sent with the same idempotency key', async ({ page }) => {
    await stubTaskList(page);
    const keys: string[] = [];
    let online = false;
    await page.route(/\/api\/v1\/delivery\/tasks\/[^/]+\/accept$/, async (route) => {
      keys.push(route.request().headers()['idempotency-key'] ?? '');
      if (!online) return route.abort('internetdisconnected');
      return route.fulfill({ json: { ...TASK, status: 'accepted', version: 2, acceptedAt: new Date().toISOString() } });
    });

    await page.goto('/delivery');
    const card = page.locator('article', { hasText: TASK.order.orderNumber });
    await card.getByRole('button', { name: 'Acceptér' }).click();

    await expect(card.getByText('Sendes når du er online')).toBeVisible();
    await expect(page.getByText('1 handling venter på at blive sendt.')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Acceptér' })).toBeDisabled();

    // Back online: the shell replays the queue.
    online = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText('1 gemt handling er sendt.')).toBeVisible();
    await expect(page.getByText('handling venter')).toHaveCount(0);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  test('a saved action the server refuses is dropped and reported', async ({ page }) => {
    await stubTaskList(page);
    let online = false;
    await page.route(/\/api\/v1\/delivery\/tasks\/[^/]+\/accept$/, (route) =>
      online
        ? route.fulfill({
            status: 409,
            contentType: 'application/problem+json',
            json: { type: 'about:blank', title: 'Conflict', status: 409, code: 'ASSIGNMENT_STATE_CONFLICT' },
          })
        : route.abort('internetdisconnected'),
    );
    await page.goto('/delivery');
    const card = page.locator('article', { hasText: TASK.order.orderNumber });
    await card.getByRole('button', { name: 'Acceptér' }).click();
    await expect(card.getByText('Sendes når du er online')).toBeVisible();

    online = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText(/DP-E2E1: den gemte handling blev afvist/)).toBeVisible();
    await expect(card.getByText('Sendes når du er online')).toHaveCount(0);
  });
});

/**
 * Service worker checks. The worker only registers in a production build (`npm run build && npm start`,
 * as in CI); against `next dev` these tests are skipped.
 */
test.describe('service worker', () => {
  async function controlled(page: Page) {
    await page.goto('/');
    const registered = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const ready = navigator.serviceWorker.ready.then(() => true);
      return Promise.race([ready, new Promise<boolean>((r) => setTimeout(() => r(false), 8_000))]);
    });
    test.skip(!registered, 'no service worker (development build)');
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  }

  test('pages fall back to the offline page without a connection', async ({ page, context }) => {
    await controlled(page);
    await context.setOffline(true);
    await page.goto('/help');
    await expect(page.getByRole('heading', { level: 1, name: 'Du er offline' })).toBeVisible();
    await context.setOffline(false);
  });

  test.describe('driver', () => {
    test.use({ storageState: AUTH('driver') });

    test('a visited driver page opens offline', async ({ page, context }) => {
      await controlled(page);
      await page.goto('/delivery');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await context.setOffline(true);
      await page.reload();
      // The cached driver page (not the generic offline page) opens and says it is waiting for a connection…
      await expect(page).toHaveURL(/\/delivery$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Du er offline' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Prøv igen' })).toBeVisible();
      // …and loads by itself when the connection is back.
      await context.setOffline(false);
      await expect(page.getByRole('link', { name: 'Opgaver' })).toBeVisible();
    });
  });
});
