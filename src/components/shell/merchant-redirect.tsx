'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageLoading, RequireSession } from '@/components/auth/require-session';
import { canUseMerchant, lastRestaurantId, pickRestaurant, staffRestaurants, type Session } from '@/lib/auth/session';
import { useHref } from '@/i18n/client';

function Go({ session }: { session: Session }) {
  const router = useRouter();
  const href = useHref();
  const first = pickRestaurant(
    staffRestaurants(session).filter((r) => canUseMerchant(r.roles)),
    lastRestaurantId(),
  );
  useEffect(() => {
    router.replace(href(first ? `/merchant/${first.id}` : '/merchant/apply'));
  }, [first, router, href]);
  return <FullPageLoading />;
}

/**
 * `/merchant` (e.g. the "application approved" email) → the first restaurant the user can manage,
 * or for an owner without one, the application status where the first restaurant is created.
 */
export function MerchantRedirect() {
  return (
    <RequireSession loginPath="/merchant/login" allow={(s) => staffRestaurants(s).some((r) => canUseMerchant(r.roles)) || s.memberships.some((m) => m.isOwner)}>
      {(session) => <Go session={session} />}
    </RequireSession>
  );
}
