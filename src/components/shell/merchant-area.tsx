'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { AreaFrame, useSessionArea, type AreaState } from '@/components/auth/area-gate';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { canUseMerchant, displayName, primaryRole, rememberRestaurant, staffRestaurants, type Session } from '@/lib/auth/session';
import { AppShell } from './app-shell';
import { RestaurantSwitcher } from './restaurant-switcher';
import { SupportBar, useSupportMode } from './support-bar';
import { SUPPORT_PERMISSIONS } from '@/lib/api/support-session';

export const MERCHANT_ME_KEY = ['merchant', 'me'] as const;

export interface MerchantContextValue {
  rid: string;
  restaurantName: string;
  permissions: ReadonlySet<string>;
  can: (permission: string) => boolean;
}

const MerchantContext = createContext<MerchantContextValue | null>(null);

/** The current restaurant and the viewer's permissions in it. Only inside a page's `AreaGate`. */
export function useMerchant(): MerchantContextValue {
  const value = useContext(MerchantContext);
  if (!value) throw new Error('useMerchant() outside the merchant area');
  return value;
}

/** Owner, manager or cashier in at least one restaurant. */
const allowMerchant = (session: Session) => staffRestaurants(session).some((r) => canUseMerchant(r.roles));

/**
 * Merchant back office: signed in, and owner/manager/cashier of the restaurant in the URL.
 * Per-restaurant permissions come from `GET /merchant/me` (the backend's own permission table).
 * Pages wrap their content in `AreaGate`.
 *
 * An admin with a running support session for this restaurant (F21) gets the screens its limited
 * permissions allow, under a banner; the API client adds the session header.
 */
export function MerchantArea({ children }: { children: ReactNode }) {
  const { rid } = useParams<{ rid: string }>();
  const support = useSupportMode();
  const inSupport = !!support && support.restaurantId === rid;
  return inSupport ? <SupportArea mode={support}>{children}</SupportArea> : <StaffArea rid={rid}>{children}</StaffArea>;
}

/** An admin working in the restaurant as support: no `/merchant/me`, the session's fixed permission set. */
function SupportArea({ mode, children }: { mode: NonNullable<ReturnType<typeof useSupportMode>>; children: ReactNode }) {
  const { state, session } = useSessionArea((s) => !!s.admin?.mfa);
  const permissions = new Set<string>(SUPPORT_PERMISSIONS);
  const context: MerchantContextValue = { rid: mode.restaurantId, restaurantName: mode.restaurantName, permissions, can: (p) => permissions.has(p) };
  return (
    <MerchantContext.Provider value={context}>
      <AreaFrame
        state={state}
        loginPath="/admin/login"
        shell={(page) => (
          <AppShell
            area="merchant"
            brandKey="brand.business"
            permissions={SUPPORT_PERMISSIONS}
            user={{ name: displayName(session!), roleKey: 'role.support' }}
            sidebarFooter={<RestaurantSwitcher restaurants={[{ id: mode.restaurantId, name: mode.restaurantName }]} currentId={mode.restaurantId} />}
          >
            <SupportBar mode={mode} />
            {page}
          </AppShell>
        )}
      >
        {children}
      </AreaFrame>
    </MerchantContext.Provider>
  );
}

function StaffArea({ rid, children }: { rid: string; children: ReactNode }) {
  const { state: sessionState, session } = useSessionArea(allowMerchant);
  const me = useQuery({
    queryKey: MERCHANT_ME_KEY,
    enabled: sessionState.status === 'ready',
    queryFn: async () => (await api.GET('/api/v1/merchant/me')).data!,
  });

  let state: AreaState = sessionState;
  const restaurants = me.data?.restaurants.filter((r) => canUseMerchant(me.data.isOwner ? [...r.roles, 'owner'] : r.roles)) ?? [];
  const restaurant = restaurants.find((r) => r.id === rid);
  // The next sign-in on this device opens this restaurant again.
  const openedId = restaurant?.id;
  useEffect(() => {
    if (openedId) rememberRestaurant(openedId);
  }, [openedId]);
  if (sessionState.status === 'ready') {
    if (me.isPending) state = { status: 'loading' };
    else if (me.isError) {
      state = isApiError(me.error) && me.error.status === 403 ? { status: 'denied' } : { status: 'error', error: me.error, retry: () => void me.refetch() };
    } else if (!restaurant) state = { status: 'denied' };
  }

  const permissions = new Set<string>(restaurant?.permissions ?? []);
  const context: MerchantContextValue | null = restaurant
    ? { rid: restaurant.id, restaurantName: restaurant.name, permissions, can: (p) => permissions.has(p) }
    : null;

  return (
    <MerchantContext.Provider value={context}>
      <AreaFrame
        state={state}
        loginPath="/merchant/login"
        shell={(page) => {
          const roles = me.data!.isOwner ? [...restaurant!.roles, 'owner' as const] : restaurant!.roles;
          const role = primaryRole(roles);
          return (
            <AppShell
              area="merchant"
              brandKey="brand.business"
              permissions={restaurant!.permissions}
              user={{ name: displayName(session!), roleKey: role ? `role.${role}` : undefined }}
              sidebarFooter={<RestaurantSwitcher restaurants={restaurants} currentId={restaurant!.id} />}
            >
              {page}
            </AppShell>
          );
        }}
      >
        {children}
      </AreaFrame>
    </MerchantContext.Provider>
  );
}
