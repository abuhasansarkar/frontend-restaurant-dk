'use client';

import Link from 'next/link';
import { List, Map as MapIcon, MapPinOff, Store } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/field';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { cn } from '@/lib/cn';
import { locationActions, useLocationState } from '@/lib/customer/location';
import { useServiceArea } from '@/lib/customer/platform';
import { useRestaurantList, type ListFilters, type Sort } from '@/lib/customer/restaurants';
import { formatNumber } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';
import { AddressSearch } from './address-search';
import { CuisineRail } from './cuisine-rail';
import { PickupMap } from './pickup-map';
import { RestaurantCard, RestaurantCardSkeleton } from './restaurant-card';

const SORTS: Sort[] = ['recommended', 'distance', 'eta', 'delivery_fee', 'rating'];

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{children}</div>;
}

/** The list while the address (or the URL's filters) are not known yet. */
export function RestaurantGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <Grid>
      {Array.from({ length: count }, (_, i) => (
        <RestaurantCardSkeleton key={i} />
      ))}
    </Grid>
  );
}

function Toggle({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'h-9 rounded-full border px-3 text-caption font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-600',
        active ? 'border-brand-700 bg-brand-100 text-brand-900' : 'border-border-subtle bg-surface text-ink-800 hover:bg-surface-sunken',
      )}
    >
      {children}
    </button>
  );
}

/**
 * Restaurants for the chosen address (C01 "Nearby", C02 listing): cuisine rail, quick filters,
 * sort, cards and "show more". With `limit`, shows a preview and a "see all" link instead.
 */
export function RestaurantBrowser({
  filters,
  onFiltersChange,
  limit,
  title,
}: {
  filters: ListFilters;
  onFiltersChange: (next: ListFilters) => void;
  limit?: number;
  title: string;
}) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const location = useLocationState();
  const list = useRestaurantList(location?.address, location?.mode ?? 'delivery', filters);
  const area = useServiceArea(location?.address?.postcode);
  const set = (patch: Partial<ListFilters>) => onFiltersChange({ ...filters, ...patch });
  const [view, setView] = useState<'list' | 'map'>('list');

  if (location === undefined) return <RestaurantGridSkeleton />;

  if (!location.address) {
    return (
      <EmptyState
        icon={<Store />}
        title={t('customer.list.needAddressTitle')}
        body={t('customer.list.needAddressBody')}
        action={<AddressSearch allowArea className="w-full max-w-md text-left" onSelect={locationActions.setAddress} />}
      />
    );
  }

  // C01: not open at this postcode yet (only once service areas are configured).
  if (area.data && !area.data.available) {
    return (
      <EmptyState
        icon={<MapPinOff />}
        title={t('customer.area.title', { postcode: area.data.postcode })}
        body={t('customer.area.body')}
        action={<AddressSearch allowArea className="w-full max-w-md text-left" onSelect={locationActions.setAddress} />}
      />
    );
  }

  const pages = list.data?.pages ?? [];
  const items = pages.flatMap((p) => p.items);
  const total = pages[0]?.total ?? 0;
  // The map is for pickup: where to go matters there, not where a courier comes from.
  const showMap = view === 'map' && location.mode === 'pickup';
  const shown = limit && !showMap ? items.slice(0, limit) : items;
  const filtered = !!(filters.cuisine || filters.openNow || filters.freeDelivery || filters.minRating);

  return (
    <section aria-labelledby="restaurants-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="restaurants-title" className="text-h2 font-bold text-ink-900">
            {title}
          </h2>
          {list.isSuccess ? (
            <p className="text-caption text-ink-600" aria-live="polite">
              {t('customer.list.count', { count: formatNumber(total, locale) })}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {location.mode === 'pickup' ? (
            <Link href={href('/pickup')} className="text-caption font-semibold text-brand-800 underline-offset-4 hover:underline">
              {t('customer.pickup.openMap')}
            </Link>
          ) : null}
          {location.mode === 'pickup' ? (
            <div role="group" aria-label={t('customer.map.view')} className="inline-flex rounded-full bg-surface-sunken p-1">
              {(['list', 'map'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-caption font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-600',
                    view === v ? 'bg-surface text-ink-900 shadow-e1' : 'text-ink-700 hover:text-ink-900',
                  )}
                >
                  {v === 'list' ? <List aria-hidden className="size-4" /> : <MapIcon aria-hidden className="size-4" />}
                  {t(`customer.map.${v}`)}
                </button>
              ))}
            </div>
          ) : null}
          <label className="flex items-center gap-2 text-caption font-semibold text-ink-800">
            {t('customer.list.sort')}
            <NativeSelect className="h-10 w-48" value={filters.sort ?? 'recommended'} onChange={(e) => set({ sort: e.target.value as Sort })}>
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`customer.list.sortBy.${s}`)}
                </option>
              ))}
            </NativeSelect>
          </label>
        </div>
      </div>

      <CuisineRail value={filters.cuisine} onChange={(cuisine) => set({ cuisine })} />
      <div role="group" aria-label={t('customer.list.filters')} className="flex flex-wrap gap-2">
        <Toggle active={!!filters.openNow} onClick={() => set({ openNow: !filters.openNow })}>
          {t('customer.list.openNow')}
        </Toggle>
        {location.mode === 'delivery' ? (
          <Toggle active={!!filters.freeDelivery} onClick={() => set({ freeDelivery: !filters.freeDelivery })}>
            {t('customer.list.freeDelivery')}
          </Toggle>
        ) : null}
        <Toggle active={filters.minRating === 4} onClick={() => set({ minRating: filters.minRating === 4 ? undefined : 4 })}>
          {t('customer.list.minRating')}
        </Toggle>
      </div>

      {pages[0]?.suggestPickup && location.mode === 'delivery' ? (
        <Alert
          tone="info"
          action={
            <Button size="sm" variant="outline" onClick={() => locationActions.setMode('pickup')}>
              {t('customer.home.showPickup')}
            </Button>
          }
        >
          {t('customer.home.suggestPickup')}
        </Alert>
      ) : null}

      {list.isPending ? (
        <Grid>
          {Array.from({ length: limit ?? 6 }, (_, i) => (
            <RestaurantCardSkeleton key={i} />
          ))}
        </Grid>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<Store />}
          title={t('customer.list.emptyTitle')}
          body={t('customer.list.emptyBody')}
          action={
            filtered ? (
              <Button variant="outline" onClick={() => onFiltersChange({ sort: filters.sort })}>
                {t('customer.list.clearFilters')}
              </Button>
            ) : undefined
          }
        />
      ) : showMap ? (
        <PickupMap items={shown} />
      ) : (
        <Grid>
          {shown.map((r) => (
            <RestaurantCard key={r.id} restaurant={r} />
          ))}
        </Grid>
      )}

      {limit && !showMap && total > shown.length ? (
        <div className="flex justify-center">
          <Button asChild variant="outline">
            <Link href={href('/restaurants')}>{t('customer.home.seeAll', { count: formatNumber(total, locale) })}</Link>
          </Button>
        </div>
      ) : (!limit || showMap) && list.hasNextPage ? (
        <div className="flex justify-center">
          <Button variant="outline" loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
            {t('customer.list.loadMore')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
