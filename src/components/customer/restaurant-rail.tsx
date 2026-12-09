'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '@/components/ui/button';
import { useLocationState } from '@/lib/customer/location';
import { useRestaurantList, type ListFilters } from '@/lib/customer/restaurants';
import { useHref, useT } from '@/i18n/client';
import { RestaurantCard, RestaurantCardSkeleton } from './restaurant-card';

/**
 * A horizontal row of restaurant cards for the chosen address ("Fastest delivery", "Top rated",
 * "More to explore"). Hidden while there are fewer than `min` restaurants to show.
 */
export function RestaurantRail({
  id,
  title,
  filters,
  excludeId,
  seeAll,
  rated,
  min = 3,
  max = 10,
}: {
  id: string;
  title: string;
  filters: ListFilters;
  excludeId?: string;
  /** Query string for the "see all" link to /restaurants. */
  seeAll?: string;
  /** Only restaurants that have a rating (for "Top rated"). */
  rated?: boolean;
  min?: number;
  max?: number;
}) {
  const t = useT();
  const href = useHref();
  const location = useLocationState();
  const list = useRestaurantList(location?.address, location?.mode ?? 'delivery', filters);
  const track = useRef<HTMLUListElement>(null);
  const items = (list.data?.pages.flatMap((p) => p.items) ?? []).filter((r) => r.id !== excludeId && r.status.open && (!rated || !!r.rating)).slice(0, max);

  if (!location?.address || list.isError || (list.isSuccess && items.length < min)) return null;

  const scroll = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({
      left: dir * el.clientWidth * 0.9,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id={`${id}-title`} className="text-h2 font-bold text-ink-900">
          {title}
        </h2>
        <div className="flex items-center gap-2">
          {seeAll !== undefined ? (
            <Link
              href={href(seeAll ? `/restaurants?${seeAll}` : '/restaurants')}
              className="rounded-md px-2 py-1 text-caption font-semibold text-brand-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
            >
              {t('customer.rails.seeAll')}
            </Link>
          ) : null}
          <span className="hidden gap-2 md:flex">
            <IconButton size="sm" variant="secondary" label={t('customer.rails.previous', { title })} onClick={() => scroll(-1)}>
              <ChevronLeft aria-hidden />
            </IconButton>
            <IconButton size="sm" variant="secondary" label={t('customer.rails.next', { title })} onClick={() => scroll(1)}>
              <ChevronRight aria-hidden />
            </IconButton>
          </span>
        </div>
      </div>
      <ul ref={track} className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
        {list.isPending
          ? Array.from({ length: 4 }, (_, i) => (
              <li key={i} className="w-72 shrink-0">
                <RestaurantCardSkeleton />
              </li>
            ))
          : items.map((r) => (
              <li key={r.id} className="w-72 shrink-0 snap-start">
                <RestaurantCard restaurant={r} className="h-full" />
              </li>
            ))}
      </ul>
    </section>
  );
}
