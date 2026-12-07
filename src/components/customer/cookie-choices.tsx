'use client';

import { useSession } from '@/lib/auth/session';
import { useT } from '@/i18n/client';
import { ConsentsCard } from './privacy-view';

/** On /cookies: a signed-in customer's consent switches (nothing optional is set for guests). */
export function CookieChoices() {
  const t = useT();
  const session = useSession();
  if (session.data?.user.kind !== 'person') return null;
  return (
    <section aria-label={t('customer.legal.cookiesSettings')}>
      <ConsentsCard />
    </section>
  );
}
