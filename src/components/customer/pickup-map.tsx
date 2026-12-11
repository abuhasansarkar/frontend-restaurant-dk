'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Clock, Footprints, Star } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ApiImage } from '@/lib/customer/api-image';
import { useLocationState } from '@/lib/customer/location';
import { nameOf } from '@/lib/customer/localized';
import type { RestaurantCardData } from '@/lib/customer/restaurants';
import { cn } from '@/lib/cn';
import { formatEtaRange, formatNumber, formatRating, formatTime } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';
import { TileMap, type MapMarker } from './tile-map';

/** C02 pickup: the restaurants on a map next to a compact list; a pin and its row select each other. */
export function PickupMap({ items }: { items: RestaurantCardData[] }) {
  const t = useT();
  const locale = useLocale();
  const location = useLocationState();
  const [selected, setSelected] = useState<string | null>(null);
  const here = location?.address ? { lat: location.address.lat, lng: location.address.lng } : null;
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

  function pick(id: string) {
    setSelected(id);
    document.getElementById(`pickup-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <TileMap
        label={t('customer.map.label')}
        markers={markers}
        here={here}
        selectedId={selected}
        onSelect={pick}
        className="h-72 sm:h-96 lg:sticky lg:top-24 lg:order-2 lg:h-[70vh]"
      />
      <ul className="flex flex-col gap-3 lg:order-1 lg:max-h-[70vh] lg:overflow-y-auto lg:p-1">
        {items.map((r) => (
          <li key={r.id} id={`pickup-${r.id}`} className="scroll-mt-24">
            <PickupRow restaurant={r} km={km(r.distanceM)} selected={selected === r.id} onFocus={() => setSelected(r.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function PickupRow({ restaurant: r, km, selected, onFocus }: { restaurant: RestaurantCardData; km: string; selected: boolean; onFocus: () => void }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  return (
    <Link
      href={href(`/r/${r.slug}`)}
      onMouseEnter={onFocus}
      onFocus={onFocus}
      className={cn(
        'flex animate-rise-in gap-3 rounded-lg border bg-surface p-3 shadow-e1 transition-[box-shadow,border-color,translate] duration-300 ease-out-soft hover:-translate-y-0.5 hover:shadow-e2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
        selected ? 'border-ink-900 ring-1 ring-ink-900' : 'border-border-subtle',
      )}
    >
      <span className="relative size-20 shrink-0 overflow-hidden rounded-md bg-surface-sunken">
        <ApiImage image={r.cover} size="thumb" alt="" className={cn('absolute inset-0 size-full', !r.status.open && 'grayscale-[60%]')} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start justify-between gap-2">
          <span className="truncate text-body-lg font-semibold text-ink-900">{r.name}</span>
          {r.rating ? (
            <span className="tnum inline-flex shrink-0 items-center gap-1 text-caption font-semibold text-ink-900">
              <Star aria-hidden className="size-4 fill-rating text-rating" />
              {formatRating(r.rating.average, locale)}
            </span>
          ) : null}
        </span>
        <span className="truncate text-caption text-ink-600">{r.cuisines.map((c) => nameOf(locale, c)).join(' · ')}</span>
        <span className="tnum mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-800">
          <span className="inline-flex items-center gap-1">
            <Footprints aria-hidden className="size-4 text-ink-500" />
            {t('customer.card.distance', { km })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock aria-hidden className="size-4 text-ink-500" />
            {formatEtaRange(r.etaMin, r.etaMax)}
          </span>
          {!r.status.open ? (
            <Badge tone="dark" size="sm">
              {r.status.nextOpenAt ? t('customer.card.opensAt', { time: formatTime(r.status.nextOpenAt, locale) }) : t('customer.card.closed')}
            </Badge>
          ) : null}
        </span>
      </span>
    </Link>
  );
}
