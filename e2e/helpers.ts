import { createHmac } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/** Dev seed (backend/src/scripts/demo-data.ts). */
export const DEMO = {
  password: 'Demo-Restaurant-2026',
  restaurantId: process.env.E2E_RESTAURANT_ID ?? ':restaurantId',
  restaurantSlug: 'demo-pizzeria',
  admins: {
    super: { email: 'superadmin@demo.test', secret: '73OI5DTGMC35GUDBIS4NAZMYC2W3OKZ7' },
    support: { email: 'support@demo.test', secret: 'VYQDSO3A3GHICJZWVOEVI76E4ZACKISW' },
  },
} as const;

/** Saved sessions written by auth.setup.ts. */
export const AUTH = (who: string) => `e2e/.auth/${who}.json`;

/** RFC 6238 code (SHA-1, 30 s, 6 digits) for a base32 secret. */
export function totp(secret: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret.replace(/=+$/, '')].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** The customer's chosen address, as the address picker stores it. */
export async function setDemoAddress(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'rdk.location.v1',
      JSON.stringify({
        address: {
          providerId: '0000a0de-0000-4000-8000-000000000002',
          text: 'Vesterbrogade 10, 1620 København V',
          postcode: '1620',
          city: 'København V',
          lat: 55.6742,
          lng: 12.5627,
        },
        mode: 'delivery',
      }),
    );
  });
}

/** axe with the WCAG 2.2 AA + best-practice rules the product commits to (11 §6). Fails on any violation. */
export async function expectAccessible(page: Page) {
  // Check the settled colours: a pulsing card (`motion-safe:animate-pulse`, e.g. new kitchen tickets)
  // would otherwise be measured half-faded.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[aria-busy=true], .animate-pulse')).toHaveCount(0, { timeout: 10_000 });
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  expect(violations.map((v) => `${v.impact}: ${v.id} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:4000';

export type Call = <T = unknown>(method: string, path: string, body?: unknown) => Promise<T>;

/** API calls with a context's cookies, sent the way the app sends them (CSRF header, origin). */
export function apiOf(context: BrowserContext, origin: string): Call {
  return async (method, path, body) => {
    let csrf = (await context.cookies(API_URL)).find((c) => c.name === 'rdk_csrf')?.value;
    if (!csrf && method !== 'GET') {
      await context.request.get(`${API_URL}/api/v1/cart`);
      csrf = (await context.cookies(API_URL)).find((c) => c.name === 'rdk_csrf')?.value;
    }
    const send = () =>
      context.request.fetch(`${API_URL}/api/v1${path}`, {
        method,
        headers: { origin, 'x-csrf-token': csrf ?? '', ...(body ? { 'content-type': 'application/json' } : {}) },
        data: body,
      });
    let res = await send();
    // Access tokens last 15 minutes: refresh once, like the app's client does.
    if (res.status() === 401) {
      const refreshed = await context.request.post(`${API_URL}/api/v1/auth/refresh`, { headers: { origin, 'x-csrf-token': csrf ?? '' } });
      if (refreshed.ok()) res = await send();
    }
    if (!res.ok()) throw new Error(`${method} ${path} → ${res.status()} ${await res.text()}`);
    return (res.status() === 204 ? null : await res.json()) as never;
  };
}

/**
 * Waits until this machine has API requests left. The API allows 300 a minute per IP, which a whole
 * run can use up; a page opened then shows errors that say nothing about the page.
 */
export async function waitForRequestQuota(context: BrowserContext, needed = 60) {
  await expect
    .poll(async () => Number((await context.request.get(`${API_URL}/api/v1/status`)).headers()['ratelimit-remaining'] ?? 0), {
      timeout: 70_000,
      intervals: [1_000, 3_000],
    })
    .toBeGreaterThan(needed);
}

/**
 * `next dev` floats its dev-tools badge in the bottom corner, where it can cover sticky save bars.
 * It never exists in production; hide it so clicks reach the page.
 */
export async function hideDevOverlay(page: Page) {
  await page.addInitScript(() => {
    const style = () => {
      const el = document.createElement('style');
      el.textContent = 'nextjs-portal { display: none !important; }';
      document.head.appendChild(el);
    };
    if (document.head) style();
    else document.addEventListener('DOMContentLoaded', style);
  });
}

export interface PlacedOrder {
  id: string;
  orderNumber: string;
  totalOre: number;
}

/**
 * Orders an interrupted run left `placed` at the demo restaurant count against the customer's limit
 * of 2 unpaid open orders (COD_LIMIT_REACHED): the customer cancels them, as they may while `placed`.
 */
export async function cancelLeftoverOrders(customer: Call) {
  type Mine = { items: { orders: { id: string; status: string; restaurant: { id: string } }[] }[] };
  const mine = await customer<Mine>('GET', '/me/orders?status=active');
  for (const o of mine.items.flatMap((c) => c.orders)) {
    if (o.restaurant.id === DEMO.restaurantId && o.status === 'placed') await customer('POST', `/orders/${o.id}/cancel`, {});
  }
}

/** A pickup order for two Margherita at the demo restaurant, placed through the API like the checkout does. */
export async function placePickupOrder(context: BrowserContext, customer: Call): Promise<{ order: PlacedOrder; checkoutId: string }> {
  const RID = DEMO.restaurantId;
  type Menu = {
    categories: {
      items: {
        id: string;
        nameDa: string;
        variants: { id: string; isDefault: boolean }[];
        modifierGroups: { minSelect: number; options: { id: string }[] }[];
      }[];
    }[];
  };
  const menu = await customer<Menu>('GET', `/restaurants/${DEMO.restaurantSlug}/menu`);
  const pizza = menu.categories.flatMap((c) => c.items).find((i) => i.nameDa === 'Margherita')!;
  const required = pizza.modifierGroups.filter((g) => g.minSelect > 0).map((g) => g.options[0]!.id);
  const cart = await customer<{ groups: { restaurant: { id: string }; lines: { id: string }[] }[] }>('POST', '/cart/items', {
    itemId: pizza.id,
    variantId: (pizza.variants.find((v) => v.isDefault) ?? pizza.variants[0])?.id,
    optionIds: required,
    qty: 2,
  });
  await customer('PUT', `/cart/restaurants/${RID}/prefs`, { fulfilment: 'pickup', scheduledFor: null, note: null });
  const quote = await customer<{ groups: { restaurant: { id: string }; totalOre: number }[] }>('POST', '/checkouts/quote', {
    groups: cart.groups.map((g) => ({ restaurantId: g.restaurant.id, fulfilment: 'pickup' })),
  });
  const placed = await context.request.post(`${API_URL}/api/v1/checkouts`, {
    headers: {
      origin: String(test.info().project.use.baseURL),
      'x-csrf-token': (await context.cookies(API_URL)).find((c) => c.name === 'rdk_csrf')?.value ?? '',
      'idempotency-key': crypto.randomUUID(),
    },
    data: {
      locale: 'da',
      groups: quote.groups.map((g) => ({ restaurantId: g.restaurant.id, fulfilment: 'pickup', paymentMethod: 'pay_at_pickup', expectedTotalOre: g.totalOre })),
    },
  });
  expect(placed.status(), await placed.text()).toBe(201);
  const body = (await placed.json()) as { id: string; orders: PlacedOrder[] };
  return { order: body.orders[0]!, checkoutId: body.id };
}
