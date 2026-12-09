'use client';

import Link from 'next/link';
import { Heart, Star } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useFavorites } from '@/lib/customer/account';
import { ApiImage } from '@/lib/customer/api-image';
import { cn } from '@/lib/cn';
import { formatRating } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';
import { FavouriteButton } from './favourite-button';

/** C13 — favourite restaurants. */
export function FavouritesView() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const favorites = useFavorites();
  const items = favorites.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h1 font-bold text-ink-900">
        {t('customer.favourites.title')}
        {items.length ? <span className="ml-2 text-ink-500">({items.length})</span> : null}
      </h1>
      {favorites.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="aspect-[4/3] rounded-lg" />
          ))}
        </div>
      ) : favorites.isError ? (
        <ErrorState error={favorites.error} onRetry={() => favorites.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Heart />}
          title={t('customer.favourites.emptyTitle')}
          body={t('customer.favourites.emptyBody')}
          action={
            <Button asChild>
              <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((f) => (
            <li
              key={f.restaurantId}
              className="group relative flex flex-col overflow-hidden rounded-lg border border-border-subtle bg-surface shadow-e1 transition-shadow hover:shadow-e2"
            >
              <div className="relative aspect-[16/9] shrink-0 bg-surface-sunken">
                <div className="absolute inset-0 overflow-hidden">
                  <ApiImage image={f.cover} alt="" className={cn('absolute inset-0 size-full', f.status !== 'live' && 'grayscale-[60%]')} />
                </div>
                {f.status !== 'live' ? (
                  <span className="absolute top-2 left-2">
                    <Badge tone="dark">{t('customer.favourites.notLive')}</Badge>
                  </span>
                ) : null}
                <span className="absolute -bottom-6 left-4 size-12 overflow-hidden rounded-lg border-2 border-surface bg-surface shadow-e1">
                  <ApiImage image={f.logo} size="thumb" alt="" className="size-full" />
                </span>
              </div>
              {/* The heart sits above the stretched link so it stays its own control. */}
              <FavouriteButton compact restaurantId={f.restaurantId} name={f.name} className="absolute top-2 right-2 z-10 rounded-full bg-surface shadow-e1" />
              <div className="flex flex-1 flex-col gap-1 px-4 pt-8 pb-4">
                <h2 className="text-body-lg font-semibold text-ink-900 group-hover:text-brand-800">
                  <Link
                    href={href(`/r/${f.slug}`)}
                    className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-600"
                  >
                    {f.name}
                  </Link>
                </h2>
                <p className="flex flex-wrap items-center gap-2 text-caption text-ink-600">
                  {f.rating?.count ? (
                    <span className="tnum inline-flex items-center gap-1">
                      <Star aria-hidden className="size-4 fill-rating text-rating" />
                      {formatRating(f.rating.average, locale)} ({f.rating.count})
                    </span>
                  ) : (
                    <span>{t('customer.card.newPlace')}</span>
                  )}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
