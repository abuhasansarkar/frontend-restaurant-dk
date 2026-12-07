import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RestaurantsView } from '@/components/customer/restaurants-view';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.list.title') };
}

/** C02 — Restaurant listing. */
export default function RestaurantsPage() {
  return (
    <Suspense>
      <RestaurantsView />
    </Suspense>
  );
}
