'use client';

import Link from 'next/link';
import { Bike, Clock, Star, Store } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { OfferBadge } from './offer';
import { RestaurantCover, RestaurantLogo } from './restaurant-images';
import { nameOf } from '@/lib/customer/localized';
import type { RestaurantCardData } from '@/lib/customer/restaurants';
import { formatEtaRange, formatMoney, formatNumber, formatRating, formatTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useHref, useLocale, useT } from '@/i18n/client';

/** Restaurant card (02 RestaurantCard): cover, logo, cuisines, rating, ETA, fee, open state. */
/** `hideFees`: on pages without the visitor's address (C03), fees and times would be guesses.
 *  `headingLevel`: 2 when the list sits directly under the page h1, else 3 (under a section h2). */
export function RestaurantCard({
  restaurant: r,
  className,
  hideFees,
  headingLevel = 3,
}: {
  restaurant: RestaurantCardData;
  className?: string;
  hideFees?: boolean;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const closed = !r.status.open;
  const km = formatNumber(Math.round(r.distanceM / 100) / 10, locale);

  return (
    <Link
      href={href(`/r/${r.slug}`)}
      className={cn(
        'group flex animate-rise-in flex-col overflow-hidden rounded-lg border border-border-subtle bg-surface shadow-e1 transition-[box-shadow,translate] duration-300 ease-out-soft hover:-translate-y-1 hover:shadow-e3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
        className,
      )}
    >
      <div className="relative aspect-[16/9] shrink-0 bg-surface-sunken">
        <div className="absolute inset-0 overflow-hidden">
          <RestaurantCover
            cover={r.cover}
            className={cn('absolute inset-0 size-full transition-transform duration-700 ease-out-soft group-hover:scale-105', closed && 'grayscale-[60%]')}
          />
        </div>
        <div className="absolute top-2 left-2 flex flex-wrap gap-1.5">
          {closed ? (
            <Badge tone="dark">
              {r.status.nextOpenAt ? t('customer.card.opensAt', { time: formatTime(r.status.nextOpenAt, locale) }) : t('customer.card.closed')}
            </Badge>
          ) : null}
          {r.badges.includes('offer') ? <OfferBadge className="h-6 px-2.5 text-caption" /> : null}
          {r.badges.includes('free_delivery') ? <Badge tone="success">{t('customer.card.freeDelivery')}</Badge> : null}
          {!r.modes.delivery ? <Badge tone="transit">{t('customer.card.pickupOnly')}</Badge> : null}
        </div>
        <span className="absolute -bottom-6 left-4 size-12 overflow-hidden rounded-lg border-2 border-surface bg-surface shadow-e1">
          <RestaurantLogo logo={r.logo} name={r.name} />
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1 px-4 pt-8 pb-4">
        <div className="flex items-start justify-between gap-2">
          <Heading className="text-body-lg font-semibold text-ink-900 group-hover:text-brand-800">{r.name}</Heading>
          {r.rating ? (
            <span
              role="img"
              className="tnum inline-flex shrink-0 items-center gap-1 text-caption font-semibold text-ink-900"
              aria-label={t('customer.card.ratingLabel', { rating: formatRating(r.rating.average, locale), count: r.rating.count })}
            >
              <Star aria-hidden className="size-4 fill-rating text-rating" />
              {formatRating(r.rating.average, locale)}
              <span className="font-normal text-ink-500">({r.rating.count})</span>
            </span>
          ) : (
            <Badge tone="neutral" size="sm">
              {t('customer.card.newPlace')}
            </Badge>
          )}
        </div>
        <p className="truncate text-caption text-ink-600">{r.cuisines.map((c) => nameOf(locale, c)).join(' · ')}</p>
        <p className={cn('tnum mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-800', hideFees && 'hidden')}>
          <span className="inline-flex items-center gap-1">
            <Clock aria-hidden className="size-4 text-ink-500" />
            {formatEtaRange(r.etaMin, r.etaMax)}
          </span>
          {r.mode === 'delivery' && r.deliveryFeeOre !== null ? (
            <span className="inline-flex items-center gap-1">
              <Bike aria-hidden className="size-4 text-ink-500" />
              {r.deliveryFeeOre === 0 ? t('customer.card.freeDelivery') : t('customer.card.deliveryFee', { fee: formatMoney(r.deliveryFeeOre, locale) })}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Store aria-hidden className="size-4 text-ink-500" />
              {t('customer.card.distance', { km })}
            </span>
          )}
          {r.minOrderOre ? <span>{t('customer.card.minOrder', { amount: formatMoney(r.minOrderOre, locale) })}</span> : null}
        </p>
      </div>
    </Link>
  );
}

export function RestaurantCardSkeleton() {
  return (
    <div aria-hidden className="overflow-hidden rounded-lg border border-border-subtle bg-surface">
      <div className="aspect-[16/9] animate-pulse bg-surface-sunken motion-reduce:animate-none" />
      <div className="flex flex-col gap-2 p-4 pt-8">
        <div className="h-5 w-2/3 animate-pulse rounded bg-surface-sunken" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-surface-sunken" />
      </div>
    </div>
  );
}
