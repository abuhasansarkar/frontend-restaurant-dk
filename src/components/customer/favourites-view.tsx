'use client';

import Link from 'next/link';
import { Heart, Star } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useFavorites } from '@/lib/customer/account';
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
        <Skeleton className="h-40 rounded-lg" />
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
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((f) => (
            <li key={f.restaurantId} className="flex items-center gap-3 rounded-lg border border-border-subtle bg-surface p-4 shadow-e1">
              <div className="min-w-0 flex-1">
                <Link href={href(`/r/${f.slug}`)} className="text-body-lg font-semibold text-ink-900 hover:text-brand-800 hover:underline">
                  {f.name}
                </Link>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-caption text-ink-600">
                  {f.rating?.count ? (
                    <span className="tnum inline-flex items-center gap-1">
                      <Star aria-hidden className="size-4 fill-rating text-rating" />
                      {formatRating(f.rating.average, locale)} ({f.rating.count})
                    </span>
                  ) : null}
                  {f.status !== 'live' ? (
                    <Badge tone="neutral" size="sm">
                      {t('customer.favourites.notLive')}
                    </Badge>
                  ) : null}
                </p>
              </div>
              <FavouriteButton restaurantId={f.restaurantId} name={f.name} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
