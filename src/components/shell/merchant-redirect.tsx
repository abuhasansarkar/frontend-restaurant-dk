'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { FullPageLoading, RequireSession } from '@/components/auth/require-session';
import { canUseMerchant, staffRestaurants, type Session } from '@/lib/auth/session';
import { useHref } from '@/i18n/client';

function Go({ session }: { session: Session }) {
  const router = useRouter();
  const href = useHref();
  const first = staffRestaurants(session).find((r) => canUseMerchant(r.roles));
  useEffect(() => {
    if (first) router.replace(href(`/merchant/${first.id}`));
  }, [first, router, href]);
  return <FullPageLoading />;
}

/** `/merchant` (e.g. the "application approved" email) → the first restaurant the user can manage. */
export function MerchantRedirect() {
  return (
    <RequireSession loginPath="/login" allow={(s) => staffRestaurants(s).some((r) => canUseMerchant(r.roles))}>
      {(session) => <Go session={session} />}
    </RequireSession>
  );
}
