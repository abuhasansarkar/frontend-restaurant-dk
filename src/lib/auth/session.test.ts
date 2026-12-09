import { describe, expect, it } from 'vitest';
import { displayName, landingPath, pickRestaurant, primaryRole, safeNext, type Session, type StaffRole } from './session';

/** A minimal session: only the fields the helpers read. */
function session(opts: { kind?: string; admin?: boolean; owner?: boolean; roles?: StaffRole[]; firstName?: string }): Session {
  const restaurants = opts.roles ? [{ id: 'r1', name: 'Demo', roles: opts.roles }] : [];
  return {
    user: { id: 'u1', kind: opts.kind ?? 'customer', firstName: opts.firstName ?? null, lastName: null, email: 'x@demo.test' },
    admin: opts.admin ? { role: 'support' } : null,
    memberships: opts.roles || opts.owner ? [{ merchantId: 'm1', isOwner: !!opts.owner, restaurants }] : [],
  } as unknown as Session;
}

describe('safeNext (AU01 §8)', () => {
  it('accepts same-origin, locale-free paths', () => {
    expect(safeNext('/merchant/r1/orders?x=1#top')).toBe('/merchant/r1/orders?x=1#top');
  });
  it.each(['//evil.example/x', 'https://evil.example', '/\\evil.example', 'javascript:alert(1)', '', null, undefined])('rejects %s', (value) => {
    expect(safeNext(value)).toBeNull();
  });
});

describe('landingPath (03 §1)', () => {
  it('sends admins to the console, keeping an admin next', () => {
    expect(landingPath(session({ admin: true }))).toBe('/admin');
    expect(landingPath(session({ admin: true }), '/admin/orders')).toBe('/admin/orders');
    expect(landingPath(session({ admin: true }), '/merchant')).toBe('/admin');
  });
  it('routes staff by role', () => {
    expect(landingPath(session({ roles: ['cashier'] }))).toBe('/merchant/r1');
    expect(landingPath(session({ roles: ['driver'] }))).toBe('/delivery');
    expect(landingPath(session({ roles: ['kitchen'] }))).toBe('/kitchen/r1');
    expect(landingPath(session({ kind: 'device', roles: ['kitchen'] }))).toBe('/kitchen/r1');
    expect(landingPath(session({ kind: 'device' }))).toBe('/device/pair');
  });
  it('sends an owner without restaurants to the application, customers home', () => {
    expect(landingPath(session({ owner: true }))).toBe('/merchant/apply');
    expect(landingPath(session({}))).toBe('/');
    expect(landingPath(session({}), '/checkout')).toBe('/checkout');
  });

  it('follows the sign-in page: shop on /login, back office on /merchant/login', () => {
    expect(landingPath(session({ roles: ['cashier'] }), null, 'customer')).toBe('/');
    expect(landingPath(session({ roles: ['cashier'] }), '/cart', 'customer')).toBe('/cart');
    expect(landingPath(session({ roles: ['cashier'] }), null, 'merchant')).toBe('/merchant/r1');
    expect(landingPath(session({}), null, 'merchant')).toBe('/merchant/apply');
    expect(landingPath(session({ admin: true }), null, 'customer')).toBe('/admin');
  });
});

describe('names and roles', () => {
  it('prefers the name, falls back to the e-mail', () => {
    expect(displayName(session({ firstName: 'Mette' }))).toBe('Mette');
    expect(displayName(session({}))).toBe('x@demo.test');
  });
  it('picks the most senior role', () => {
    expect(primaryRole(['driver', 'manager'])).toBe('manager');
    expect(primaryRole([])).toBeUndefined();
  });
});

describe('pickRestaurant', () => {
  const list = [
    { id: 'burger', status: 'draft' },
    { id: 'pizza', status: 'live' },
    { id: 'cafe', status: 'live' },
  ];
  it('opens the last used restaurant, else the first live one, else the first', () => {
    expect(pickRestaurant(list, 'cafe')?.id).toBe('cafe');
    expect(pickRestaurant(list, 'gone')?.id).toBe('pizza');
    expect(pickRestaurant(list)?.id).toBe('pizza');
    expect(pickRestaurant([{ id: 'burger', status: 'draft' }])?.id).toBe('burger');
    expect(pickRestaurant([])).toBeUndefined();
  });
});
