'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';

export type Session = Schemas['Session'];
export type StaffRole = Session['memberships'][number]['restaurants'][number]['roles'][number];
export type AdminRole = NonNullable<Session['admin']>['role'];

export const SESSION_KEY = ['session'] as const;

/** The signed-in user, or `null` when signed out. 401 is a normal answer here, not an error. */
async function fetchSession(): Promise<Session | null> {
  try {
    const { data } = await api.GET('/api/v1/me/session');
    return data ?? null;
  } catch (error) {
    if (isApiError(error) && error.status === 401) return null;
    throw error;
  }
}

export function useSession() {
  return useQuery({ queryKey: SESSION_KEY, queryFn: fetchSession, staleTime: 5 * 60_000 });
}

/** Store a session the API just returned (login, TOTP, invite, pairing) without refetching. */
export function useSetSession() {
  const queryClient = useQueryClient();
  return (session: Session | null) => queryClient.setQueryData(SESSION_KEY, session);
}

export function displayName(session: Session): string {
  const { firstName, lastName, email } = session.user;
  return [firstName, lastName].filter(Boolean).join(' ') || email || '—';
}

/** Restaurants the user works in, with their roles (owners get `owner` everywhere). */
export function staffRestaurants(session: Session) {
  return session.memberships.flatMap((m) =>
    m.restaurants.map((r) => ({
      id: r.id,
      name: r.name,
      status: r.status,
      roles: m.isOwner && !r.roles.includes('owner') ? [...r.roles, 'owner' as const] : r.roles,
    })),
  );
}

const BACK_OFFICE: readonly StaffRole[] = ['owner', 'manager', 'cashier'];

/** One job the user has: a role in a restaurant, and the screens it opens (locale-free path). */
export interface Workplace {
  id: string;
  name: string;
  /** The company behind the restaurant. */
  company: string;
  role: StaffRole;
  href: string;
}

/**
 * Every place the user works, for "you are <role> at <restaurant>" and the switch between jobs.
 * The back office covers the kitchen screens, so `kitchen` is listed only on its own; driving is
 * always its own job because it has its own app.
 */
export function workplaces(session: Session): Workplace[] {
  const companies = new Map(session.memberships.flatMap((m) => m.restaurants.map((r) => [r.id, m.merchantName] as const)));
  return staffRestaurants(session).flatMap((r) => {
    const at = { id: r.id, name: r.name, company: companies.get(r.id) ?? '' };
    const main = primaryRole(r.roles.filter((role) => role !== 'driver'));
    return [
      ...(main ? [{ ...at, role: main, href: main === 'kitchen' ? `/kitchen/${r.id}` : `/merchant/${r.id}` }] : []),
      ...(r.roles.includes('driver') ? [{ ...at, role: 'driver' as const, href: '/delivery' }] : []),
    ];
  });
}

/** The restaurant the back office opened last on this device (see `rememberRestaurant`). */
const LAST_RESTAURANT_KEY = 'rdk.merchant.lastRestaurant';

export function lastRestaurantId(): string | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(LAST_RESTAURANT_KEY);
  } catch {
    return null;
  }
}

export function rememberRestaurant(id: string) {
  try {
    window.localStorage.setItem(LAST_RESTAURANT_KEY, id);
  } catch {
    // Private mode: the next sign-in simply picks a live restaurant.
  }
}

/**
 * Which of several restaurants to open: the one used last on this device, else the first live
 * one (a draft branch has no orders yet), else the first.
 */
export function pickRestaurant<T extends { id: string; status?: string }>(list: readonly T[], lastId?: string | null): T | undefined {
  return list.find((r) => r.id === lastId) ?? list.find((r) => r.status === 'live') ?? list[0];
}

/** Primary role for the shell label: owner > manager > cashier > kitchen > driver. */
export function primaryRole(roles: readonly StaffRole[]): StaffRole | undefined {
  return (['owner', 'manager', 'cashier', 'kitchen', 'driver'] as const).find((r) => roles.includes(r));
}

export function canUseMerchant(roles: readonly StaffRole[]) {
  return roles.some((r) => BACK_OFFICE.includes(r));
}

/**
 * Where a user lands after sign-in (docs/frontend-ui-design/03 §1). Returned paths are
 * locale-free; callers localise them.
 */
/**
 * The sign-in page a session started on: customers land on the shop even when they also work
 * for a restaurant; the business page opens the back office (or the owner application).
 */
export type LoginPortal = 'customer' | 'merchant' | 'admin';

export function landingPath(session: Session, next?: string | null, portal?: LoginPortal, lastId: string | null = null): string {
  if (session.admin) return next?.startsWith('/admin') ? next : '/admin';
  if (portal === 'customer' && session.user.kind !== 'device') return next ?? '/';
  const restaurants = staffRestaurants(session);
  if (session.user.kind === 'device') return restaurants[0] ? `/kitchen/${restaurants[0].id}` : '/device/pair';
  if (next) return next;
  const backOffice = pickRestaurant(
    restaurants.filter((r) => canUseMerchant(r.roles)),
    lastId,
  );
  if (backOffice) return `/merchant/${backOffice.id}`;
  if (restaurants.some((r) => r.roles.includes('driver'))) return '/delivery';
  const kitchen = pickRestaurant(
    restaurants.filter((r) => r.roles.includes('kitchen')),
    lastId,
  );
  if (kitchen) return `/kitchen/${kitchen.id}`;
  // An applicant (or an approved owner without a restaurant yet): the application status (M01).
  if (session.memberships.some((m) => m.isOwner)) return '/merchant/apply';
  // The business page without a business yet: start the owner application.
  return portal === 'merchant' ? '/merchant/apply' : '/';
}

/**
 * `next` is only accepted as a same-origin, locale-free path (AU01 §8): it must start with a
 * single `/`, and must not be a protocol-relative URL or contain a backslash.
 */
export function safeNext(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  try {
    const url = new URL(value, 'http://local.invalid');
    if (url.origin !== 'http://local.invalid') return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}
