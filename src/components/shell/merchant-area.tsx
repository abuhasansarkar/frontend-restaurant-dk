'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { FullPageLoading, RequireSession } from '@/components/auth/require-session';
import { ErrorState, PermissionState } from '@/components/ui/states';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { canUseMerchant, displayName, primaryRole, staffRestaurants, type Session } from '@/lib/auth/session';
import { AppShell } from './app-shell';
import { RestaurantSwitcher } from './restaurant-switcher';

export const MERCHANT_ME_KEY = ['merchant', 'me'] as const;

/** Owner, manager or cashier in at least one restaurant. */
const allowMerchant = (session: Session) => staffRestaurants(session).some((r) => canUseMerchant(r.roles));

function MerchantShell({ session, children }: { session: Session; children: ReactNode }) {
  const { rid } = useParams<{ rid: string }>();
  // Per-restaurant permissions come from the backend's own permission table.
  const me = useQuery({
    queryKey: MERCHANT_ME_KEY,
    queryFn: async () => (await api.GET('/api/v1/merchant/me')).data!,
  });

  if (me.isPending) return <FullPageLoading />;
  if (me.isError) {
    if (isApiError(me.error) && me.error.status === 403) return <PermissionState />;
    return <ErrorState error={me.error} onRetry={() => me.refetch()} variant="page" />;
  }

  const restaurants = me.data.restaurants.filter((r) => canUseMerchant(me.data.isOwner ? [...r.roles, 'owner'] : r.roles));
  const restaurant = restaurants.find((r) => r.id === rid);
  if (!restaurant) {
    return (
      <main id="main" className="min-h-dvh bg-canvas px-4">
        <PermissionState />
      </main>
    );
  }
  const roles = me.data.isOwner ? [...restaurant.roles, 'owner' as const] : restaurant.roles;
  const role = primaryRole(roles);

  return (
    <AppShell
      area="merchant"
      brandKey="brand.business"
      permissions={restaurant.permissions}
      user={{ name: displayName(session), roleKey: role ? `role.${role}` : undefined }}
      sidebarFooter={<RestaurantSwitcher restaurants={restaurants} currentId={restaurant.id} />}
    >
      {children}
    </AppShell>
  );
}

/** Merchant back office: signed in, and owner/manager/cashier of the restaurant in the URL. */
export function MerchantArea({ children }: { children: ReactNode }) {
  return (
    <RequireSession loginPath="/login" allow={allowMerchant}>
      {(session) => <MerchantShell session={session}>{children}</MerchantShell>}
    </RequireSession>
  );
}
