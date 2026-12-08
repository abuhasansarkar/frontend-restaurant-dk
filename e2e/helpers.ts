import { createHmac } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Dev seed (backend/src/scripts/demo-data.ts). */
export const DEMO = {
  password: 'Demo-Restaurant-2026',
  restaurantId: '01a25075-6ef2-749f-9e35-855a274df4cd',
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
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[aria-busy=true], .animate-pulse')).toHaveCount(0, { timeout: 10_000 });
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  expect(violations.map((v) => `${v.impact}: ${v.id} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}
