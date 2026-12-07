'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ListFilters, Sort } from '@/lib/customer/restaurants';
import { useT } from '@/i18n/client';
import { ModeToggle } from './address-pill';
import { RestaurantBrowser } from './restaurant-browser';

const SORTS = new Set(['recommended', 'distance', 'eta', 'delivery_fee', 'rating']);

/** C02 — the full listing; filters live in the URL so the page can be shared and restored. */
export function RestaurantsView() {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const sort = params.get('sort');
  const filters: ListFilters = {
    cuisine: params.get('cuisine') ?? undefined,
    openNow: params.get('openNow') === '1',
    freeDelivery: params.get('freeDelivery') === '1',
    minRating: params.get('minRating') ? Number(params.get('minRating')) : undefined,
    sort: sort && SORTS.has(sort) ? (sort as Sort) : undefined,
  };

  function update(next: ListFilters) {
    const q = new URLSearchParams();
    if (next.cuisine) q.set('cuisine', next.cuisine);
    if (next.openNow) q.set('openNow', '1');
    if (next.freeDelivery) q.set('freeDelivery', '1');
    if (next.minRating) q.set('minRating', String(next.minRating));
    if (next.sort && next.sort !== 'recommended') q.set('sort', next.sort);
    const qs = q.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-h1 font-bold text-ink-900">{t('customer.list.title')}</h1>
        <ModeToggle />
      </div>
      <RestaurantBrowser title={t('customer.home.nearby')} filters={filters} onFiltersChange={update} />
    </div>
  );
}
