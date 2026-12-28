import { describe, expect, it } from 'vitest';
import { displayName, landingPath, pickRestaurant, primaryRole, safeNext, workplaces, type Session, type StaffRole } from './session';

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

describe('workplaces', () => {
  const at = (id: string, name: string, roles: StaffRole[]) => ({ id, name, status: 'live', roles });
  const worker = (isOwner: boolean, restaurants: ReturnType<typeof at>[]) =>
    ({ ...session({}), memberships: [{ merchantId: 'm1', merchantName: 'Madhus ApS', isOwner, restaurants }] }) as unknown as Session;

  it('names the restaurant, the company, the role and its screens', () => {
    expect(workplaces(worker(false, [at('r1', 'Pizza Bar', ['cashier', 'kitchen'])]))).toEqual([
      { id: 'r1', name: 'Pizza Bar', company: 'Madhus ApS', role: 'cashier', href: '/merchant/r1' },
    ]);
    expect(workplaces(worker(false, [at('r1', 'Pizza Bar', ['kitchen'])]))[0]).toMatchObject({ role: 'kitchen', href: '/kitchen/r1' });
  });
  it('keeps different roles in different restaurants apart, and driving as its own job', () => {
    const jobs = workplaces(worker(false, [at('r1', 'Pizza Bar', ['manager', 'driver']), at('r2', 'Sushi', ['driver'])]));
    expect(jobs.map((j) => [j.name, j.role, j.href])).toEqual([
      ['Pizza Bar', 'manager', '/merchant/r1'],
      ['Pizza Bar', 'driver', '/delivery'],
      ['Sushi', 'driver', '/delivery'],
    ]);
  });
  it('makes an owner the owner of every restaurant, and gives customers and applicants none', () => {
    expect(workplaces(worker(true, [at('r1', 'A', []), at('r2', 'B', [])])).map((j) => j.role)).toEqual(['owner', 'owner']);
    expect(workplaces(worker(true, []))).toEqual([]);
    expect(workplaces(session({}))).toEqual([]);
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
