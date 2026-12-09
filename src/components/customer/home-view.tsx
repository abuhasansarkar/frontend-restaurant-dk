'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Map, MapPin } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth/session';
import { locationActions, useLocationState } from '@/lib/customer/location';
import { useRestaurantList, type ListFilters } from '@/lib/customer/restaurants';
import { useHref, useT } from '@/i18n/client';
import { AddressSearch } from './address-search';
import { BannerCarousel } from './banner-carousel';
import { RestaurantBrowser } from './restaurant-browser';
import { RecentRail } from './recent-rail';
import { RestaurantRail } from './restaurant-rail';

/** Rails (fastest, top rated) only pay off once the list is long enough to scroll past. */
const RAILS_MIN_TOTAL = 12;

/** C01 — hero with the address search until an address is chosen, then nearby restaurants. */
export function HomeView() {
  const t = useT();
  const href = useHref();
  const location = useLocationState();
  const session = useSession();
  const [filters, setFilters] = useState<ListFilters>({});
  const firstName = session.data?.user.firstName;
  const all = useRestaurantList(location?.address, location?.mode ?? 'delivery', {});
  const total = all.data?.pages[0]?.total ?? 0;

  return (
    <div className="flex flex-col gap-10">
      {location === undefined || !location.address ? (
        <>
          {/* Before hydration the address is unknown: the server sends the hero (most first visits have no
              address), and a head script hides it in favour of a skeleton when one is saved (see HAS_ADDRESS_SCRIPT in location-key.ts). */}
          {location === undefined ? (
            <div data-home-known="">
              <Skeleton className="h-48 rounded-xl" />
            </div>
          ) : null}
          <section data-home-new={location === undefined ? '' : undefined} className="rounded-xl bg-brand-50 px-6 py-10 md:px-10 md:py-14">
            <h1 className="max-w-2xl text-display font-bold text-ink-900">{t('customer.home.heroTitle')}</h1>
            <p className="mt-2 max-w-xl text-body-lg text-ink-600">{t('customer.home.heroBody')}</p>
            <AddressSearch className="mt-6 max-w-xl" onSelect={locationActions.setAddress} />
          </section>
        </>
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div>
            {firstName ? <p className="text-body text-ink-600">{t('customer.home.greeting', { name: firstName })}</p> : null}
            <h1 className="flex items-center gap-2 text-h1 font-bold text-ink-900">
              <MapPin aria-hidden className="size-6 shrink-0 text-brand-700" />
              {location.mode === 'delivery'
                ? t('customer.home.deliveringTo', { address: location.address.text.split(',')[0]! })
                : t('customer.home.pickupNear', { address: location.address.text.split(',')[0]! })}
            </h1>
          </div>
        </section>
      )}
      {location?.address?.lat && location.mode === 'pickup' ? (
        <Link
          href={href('/pickup')}
          className="group flex items-center gap-4 rounded-xl border border-border-subtle bg-surface p-4 shadow-e1 transition-shadow hover:shadow-e2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-800">
            <Map className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body-lg font-semibold text-ink-900">{t('customer.pickup.promoTitle')}</span>
            <span className="block text-caption text-ink-600">{t('customer.pickup.promoBody')}</span>
          </span>
          <span className="text-caption font-semibold text-brand-800 group-hover:underline">{t('customer.pickup.openMap')}</span>
        </Link>
      ) : null}
      {location?.address ? <BannerCarousel city={location.address.city} /> : null}
      {/* Rails only while no filter is chosen: with one, the list below answers the question. */}
      {location?.address && !filters.cuisine && !filters.openNow && !filters.freeDelivery && !filters.minRating ? <RecentRail id="home-recent" /> : null}
      {/* With only a handful of restaurants the rails would repeat the list below, so they wait until there are RAILS_MIN_TOTAL. */}
      {location?.address && total >= RAILS_MIN_TOTAL && !filters.cuisine && !filters.openNow && !filters.freeDelivery && !filters.minRating ? (
        <>
          <RestaurantRail id="rail-fastest" title={t('customer.rails.fastest')} filters={{ sort: 'eta' }} seeAll="sort=eta" />
          <RestaurantRail id="rail-rated" title={t('customer.rails.topRated')} filters={{ sort: 'rating' }} seeAll="sort=rating" rated min={2} />
        </>
      ) : null}
      <RestaurantBrowser title={t('customer.home.allRestaurants')} filters={filters} onFiltersChange={setFilters} limit={9} />
    </div>
  );
}
