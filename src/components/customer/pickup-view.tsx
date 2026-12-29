'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { LocateFixed, MapPinOff, Store } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/field';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { cn } from '@/lib/cn';
import { locationActions, useLocationState } from '@/lib/customer/location';
import { useServiceArea } from '@/lib/customer/platform';
import { useRestaurantList, type ListFilters, type Sort } from '@/lib/customer/restaurants';
import { formatNumber } from '@/lib/format';
import { useLocale, useT } from '@/i18n/client';
import { AddressSearch } from './address-search';
import { RestaurantCard, RestaurantCardSkeleton } from './restaurant-card';
import { TileMap, type LatLng, type MapMarker } from './tile-map';

const SORTS: Sort[] = ['distance', 'rating', 'eta', 'recommended'];

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'h-9 rounded-full border px-3 text-caption font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-600',
        active ? 'border-ink-900 bg-ink-900 text-white' : 'border-border-subtle bg-surface text-ink-800 hover:bg-surface-sunken',
      )}
    >
      {children}
    </button>
  );
}

/**
 * Pickup nearby: restaurant cards next to a map of where they are. Visiting the page switches the
 * order mode to pickup. A pin and its card select each other (hover/focus a card, click a pin).
 */
export function PickupView() {
  const t = useT();
  const locale = useLocale();
  const location = useLocationState();
  const [filters, setFilters] = useState<ListFilters>({ sort: 'distance' });
  const [selected, setSelected] = useState<string | null>(null);
  // After "Søg i dette område": list around the map's centre instead of the address.
  const [areaCenter, setAreaCenter] = useState<LatLng | null>(null);
  const list = useRestaurantList(areaCenter ?? location?.address, 'pickup', filters);
  const area = useServiceArea(location?.address?.postcode);

  useEffect(() => {
    if (location && location.mode !== 'pickup') locationActions.setMode('pickup');
  }, [location]);

  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  const km = (m: number) => formatNumber(Math.round(m / 100) / 10, locale);
  const markers: MapMarker[] = items
    .filter((r) => r.location)
    .map((r) => ({
      id: r.id,
      lat: r.location!.lat,
      lng: r.location!.lng,
      label: r.name,
      title: t('customer.map.pin', { name: r.name, km: km(r.distanceM) }),
      dimmed: !r.status.open,
    }));
  const here = location?.address ? { lat: location.address.lat, lng: location.address.lng } : null;

  function searchArea(center: LatLng) {
    setSelected(null);
    setAreaCenter(center);
  }

  function pick(id: string) {
    setSelected(id);
    document.getElementById(`pickup-card-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  const heading = <h1 className="text-h1 font-bold text-ink-900">{t('customer.pickup.title')}</h1>;

  if (location === undefined) {
    return (
      <div className="flex flex-col gap-6">
        {heading}
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <RestaurantCardSkeleton key={i} />
          ))}
        </div>
      </div>
    );
  }
  if (!location.address) {
    return (
      <div className="flex flex-col gap-6">
        {heading}
        <EmptyState
          icon={<Store />}
          title={t('customer.list.needAddressTitle')}
          body={t('customer.pickup.needAddressBody')}
          action={<AddressSearch allowArea className="w-full max-w-md text-left" onSelect={locationActions.setAddress} />}
        />
      </div>
    );
  }
  if (area.data && !area.data.available) {
    return (
      <div className="flex flex-col gap-6">
        {heading}
        <EmptyState icon={<MapPinOff />} title={t('customer.area.title', { postcode: area.data.postcode })} body={t('customer.area.body')} />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        <div>
          {heading}
          {list.isSuccess ? (
            <p className="text-caption text-ink-600" aria-live="polite">
              {t('customer.list.count', { count: formatNumber(total, locale) })}
              {areaCenter ? ` · ${t('customer.map.showingArea')}` : null}
            </p>
          ) : null}
          {areaCenter ? (
            <button
              type="button"
              onClick={() => setAreaCenter(null)}
              className="mt-1 inline-flex items-center gap-1 rounded-md text-caption font-semibold text-brand-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
            >
              <LocateFixed aria-hidden className="size-4" />
              {t('customer.map.backToAddress')}
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Chip active={!!filters.openNow} onClick={() => setFilters({ ...filters, openNow: !filters.openNow })}>
            {t('customer.list.openNow')}
          </Chip>
          <Chip active={filters.minRating === 4} onClick={() => setFilters({ ...filters, minRating: filters.minRating === 4 ? undefined : 4 })}>
            {t('customer.list.minRating')}
          </Chip>
          <label className="ml-auto flex items-center gap-2 text-caption font-semibold text-ink-800">
            {t('customer.list.sort')}
            <NativeSelect className="h-9 w-44" value={filters.sort ?? 'distance'} onChange={(e) => setFilters({ ...filters, sort: e.target.value as Sort })}>
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`customer.list.sortBy.${s}`)}
                </option>
              ))}
            </NativeSelect>
          </label>
        </div>

        {/* On small screens the map comes first, above the cards. */}
        <TileMap
          label={t('customer.map.label')}
          markers={markers}
          here={here}
          focus={areaCenter}
          selectedId={selected}
          onSelect={pick}
          onSearchArea={searchArea}
          className="h-72 sm:h-96 lg:hidden"
        />

        {list.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }, (_, i) => (
              <RestaurantCardSkeleton key={i} />
            ))}
          </div>
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon={<Store />} title={t('customer.list.emptyTitle')} body={t('customer.list.emptyBody')} />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {items.map((r) => (
              <li
                key={r.id}
                id={`pickup-card-${r.id}`}
                className={cn('scroll-mt-24 rounded-lg transition-shadow', selected === r.id && 'ring-2 ring-ink-900 ring-offset-2 ring-offset-canvas')}
                onMouseEnter={() => setSelected(r.id)}
                onFocus={() => setSelected(r.id)}
              >
                <RestaurantCard restaurant={r} className="h-full" headingLevel={2} />
              </li>
            ))}
          </ul>
        )}
        {list.hasNextPage ? (
          <div className="flex justify-center">
            <Button variant="outline" loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
              {t('customer.list.loadMore')}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="sticky top-20 hidden lg:block">
        <TileMap
          label={t('customer.map.label')}
          markers={markers}
          here={here}
          focus={areaCenter}
          selectedId={selected}
          onSelect={pick}
          onSearchArea={searchArea}
          className="h-[calc(100dvh-6.5rem)] min-h-96"
        />
      </div>
    </div>
  );
}
