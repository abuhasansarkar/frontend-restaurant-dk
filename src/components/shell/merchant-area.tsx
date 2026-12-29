'use client';

import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { AreaFrame, useSessionArea, type AreaState } from '@/components/auth/area-gate';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { canUseMerchant, displayName, primaryRole, rememberRestaurant, staffRestaurants, workplaces, type Session, type StaffRole } from '@/lib/auth/session';
import { useT } from '@/i18n/client';
import { AppShell } from './app-shell';
import { SupportBar, useSupportMode } from './support-bar';
import { WorkplaceBadge } from './workplace';
import { SUPPORT_PERMISSIONS } from '@/lib/api/support-session';

export const MERCHANT_ME_KEY = ['merchant', 'me'] as const;

export interface MerchantContextValue {
  rid: string;
  restaurantName: string;
  /** The company that runs the restaurant; unknown in a support session. */
  company?: string;
  /** The viewer's role in this restaurant. */
  role?: StaffRole | 'support';
  permissions: ReadonlySet<string>;
  can: (permission: string) => boolean;
  /** How many of the viewer's restaurants they may read reports of (F41); 0 in a support session. */
  reportRestaurants: number;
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
  const t = useT();
  const { state, session } = useSessionArea((s) => !!s.admin?.mfa);
  const permissions = new Set<string>(SUPPORT_PERMISSIONS);
  const context: MerchantContextValue = {
    rid: mode.restaurantId,
    restaurantName: mode.restaurantName,
    role: 'support',
    permissions,
    can: (p) => permissions.has(p),
    reportRestaurants: 0,
  };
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
            workplace={<WorkplaceBadge name={mode.restaurantName} role={t('shell.workplace.supportSession')} />}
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
  const t = useT();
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
  const role = restaurant && primaryRole(me.data!.isOwner ? [...restaurant.roles, 'owner'] : restaurant.roles);
  const context: MerchantContextValue | null = restaurant
    ? {
        rid: restaurant.id,
        restaurantName: restaurant.name,
        company: me.data!.merchant.name,
        role,
        permissions,
        can: (p) => permissions.has(p),
        reportRestaurants: restaurants.filter((r) => r.permissions.includes('report.read')).length,
      }
    : null;

  return (
    <MerchantContext.Provider value={context}>
      <AreaFrame
        state={state}
        loginPath="/merchant/login"
        shell={(page) => (
          <AppShell
            area="merchant"
            brandKey="brand.business"
            permissions={restaurant!.permissions}
            user={{ name: displayName(session!), roleKey: role ? `role.${role}` : undefined }}
            workplace={
              <WorkplaceBadge
                name={restaurant!.name}
                role={role ? t(`role.${role}`) : ''}
                places={workplaces(session!)}
                isCurrent={(p) => p.id === restaurant!.id && p.role !== 'driver'}
              />
            }
          >
            {page}
          </AppShell>
        )}
      >
        {children}
      </AreaFrame>
    </MerchantContext.Provider>
  );
}
