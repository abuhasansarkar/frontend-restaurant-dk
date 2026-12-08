import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RestaurantGridSkeleton } from '@/components/customer/restaurant-browser';
import { RestaurantsView } from '@/components/customer/restaurants-view';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.list.title') };
}

/** C02 — Restaurant listing. */
export default function RestaurantsPage() {
  return (
    <Suspense fallback={<Fallback />}>
      <RestaurantsView />
    </Suspense>
  );
}

/** Sent with the HTML: the view itself waits for the URL's filters, so keep its heading and space. */
async function Fallback() {
  const t = await getT();
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h1 font-bold text-ink-900">{t('customer.list.title')}</h1>
      <RestaurantGridSkeleton />
    </div>
  );
}
