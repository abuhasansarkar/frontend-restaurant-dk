import type { Metadata } from 'next';
import { Suspense } from 'react';
import { GroupOrderView } from '@/components/customer/group-order-view';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  // The address is the key to the list: not for search engines, nor for other sites' logs.
  return { title: t('customer.group.badge'), robots: { index: false }, referrer: 'same-origin' };
}

/** F39 — a group order behind its shared link. */
export default function Page() {
  return (
    <Suspense>
      <GroupOrderView />
    </Suspense>
  );
}
