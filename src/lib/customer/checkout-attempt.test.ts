import { afterEach, expect, it, vi } from 'vitest';
import { clearAttempt, prepareAttempt, readAttempt } from './checkout-attempt';
import { customerLinks } from '../app-links';

afterEach(() => vi.unstubAllGlobals());

it('reuses only the same checkout and never persists raw customer data', async () => {
  const tab = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => tab.get(k),
    setItem: (k: string, v: string) => tab.set(k, v),
    removeItem: (k: string) => tab.delete(k),
  });
  const payload = { name: 'Demo customer', amount: 5000 };
  const first = await prepareAttempt(payload, null);
  expect(readAttempt()).toEqual(first);
  expect([...tab.values()].join('')).not.toContain(payload.name);
  expect((await prepareAttempt(payload, readAttempt())).key).toBe(first.key);
  const changed = await prepareAttempt({ ...payload, amount: 7000 }, readAttempt());
  expect(changed.key).not.toBe(first.key);
  clearAttempt(first.key);
  expect(readAttempt()).toEqual(changed);
  clearAttempt(changed.key);
  expect(readAttempt()).toBeNull();
});
it('retains the in-memory attempt when tab storage is blocked', async () => {
  vi.stubGlobal('sessionStorage', undefined);
  const a = await prepareAttempt(['cart'], null);
  expect(await prepareAttempt(['cart'], a)).toEqual(a);
  expect(readAttempt()).toBeNull();
});
it('publishes no app associations until signed identifiers are configured', () => {
  expect(customerLinks({}).android).toEqual([]);
  expect(customerLinks({}).apple.applinks.details).toEqual([]);
  const links = customerLinks({
    IOS_CUSTOMER_APP_ID: '012345ABCD.dk.example.customer',
    ANDROID_CUSTOMER_PACKAGE: 'dk.example.customer',
    ANDROID_CUSTOMER_SHA256: Array(32).fill('AB').join(':'),
  });
  expect(links.apple.applinks.details[0]?.paths).toContain('/en/orders/*');
  expect(links.android[0]?.target.package_name).toBe('dk.example.customer');
});
