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
      roles: m.isOwner && !r.roles.includes('owner') ? [...r.roles, 'owner' as const] : r.roles,
    })),
  );
}

const BACK_OFFICE: readonly StaffRole[] = ['owner', 'manager', 'cashier'];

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
export function landingPath(session: Session, next?: string | null): string {
  if (session.admin) return next?.startsWith('/admin') ? next : '/admin';
  const restaurants = staffRestaurants(session);
  if (session.user.kind === 'device') return restaurants[0] ? `/kitchen/${restaurants[0].id}` : '/device/pair';
  if (next) return next;
  const backOffice = restaurants.find((r) => canUseMerchant(r.roles));
  if (backOffice) return `/merchant/${backOffice.id}`;
  if (restaurants.some((r) => r.roles.includes('driver'))) return '/delivery';
  const kitchen = restaurants.find((r) => r.roles.includes('kitchen'));
  if (kitchen) return `/kitchen/${kitchen.id}`;
  // An applicant (or an approved owner without a restaurant yet): the application status (M01).
  if (session.memberships.some((m) => m.isOwner)) return '/merchant/apply';
  return '/';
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
