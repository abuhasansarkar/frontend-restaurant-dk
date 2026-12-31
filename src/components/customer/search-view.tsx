'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Search, TrendingUp, UtensilsCrossed } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/field';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useSearch, type SearchSort } from '@/lib/customer/account';
import { locationActions, useLocationState } from '@/lib/customer/location';
import { nameOf } from '@/lib/customer/localized';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';
import { AddressSearch } from './address-search';
import { CuisineRail } from './cuisine-rail';
import { OfferBadge } from './offer';
import { RecentRail } from './recent-rail';
import { RestaurantCard, RestaurantCardSkeleton } from './restaurant-card';

const SORTS: SearchSort[] = ['relevance', 'price_asc', 'price_desc'];
type Tab = 'all' | 'restaurants' | 'dishes';

/** C06 — search restaurants and dishes for the chosen address; query, sort and tab live in the URL. */
export function SearchView() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const q = params.get('q') ?? '';
  const sortParam = params.get('sort') as SearchSort | null;
  const sort: SearchSort = sortParam && SORTS.includes(sortParam) ? sortParam : 'relevance';
  const tabParam = params.get('type');
  const tab: Tab = tabParam === 'restaurants' || tabParam === 'dishes' ? tabParam : 'all';
  const [draft, setDraft] = useState(q);
  const location = useLocationState();
  const search = useSearch(location?.address, location?.mode ?? 'delivery', q, sort);

  function go(next: { q?: string; sort?: SearchSort; type?: Tab }) {
    const query = new URLSearchParams();
    const nq = next.q ?? q;
    if (nq) query.set('q', nq);
    const ns = next.sort ?? sort;
    if (ns !== 'relevance') query.set('sort', ns);
    const nt = next.type ?? tab;
    if (nt !== 'all') query.set('type', nt);
    router.replace(`${pathname}?${query}`, { scroll: false });
  }

  const hits = search.data?.items ?? [];
  const dishes = hits.flatMap((h) => h.dishes.map((d) => ({ ...d, restaurant: h.restaurant })));
  const restaurants = hits.map((h) => h.restaurant);
  const tabs: { id: Tab; label: string }[] = [
    { id: 'all', label: t('customer.search.tabs.all', { count: formatNumber(restaurants.length + dishes.length, locale) }) },
    { id: 'restaurants', label: t('customer.search.tabs.restaurants', { count: formatNumber(restaurants.length, locale) }) },
    { id: 'dishes', label: t('customer.search.tabs.dishes', { count: formatNumber(dishes.length, locale) }) },
  ];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="sr-only">{t('customer.search.title')}</h1>
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          go({ q: draft.trim() });
        }}
      >
        <label className="relative flex-1">
          <span className="sr-only">{t('customer.search.placeholder')}</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-500" />
          <Input
            type="search"
            size="lg"
            enterKeyHint="search"
            autoFocus={!q}
            value={draft}
            maxLength={80}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('customer.search.placeholder')}
            className="pl-10"
          />
        </label>
        <Button type="submit" size="lg">
          {t('customer.search.submit')}
        </Button>
      </form>

      {location === undefined ? null : !location.address ? (
        <EmptyState
          icon={<Search />}
          title={t('customer.list.needAddressTitle')}
          body={t('customer.list.needAddressBody')}
          action={<AddressSearch allowArea className="w-full max-w-md text-left" onSelect={locationActions.setAddress} />}
        />
      ) : q.trim().length < 2 ? (
        <div className="flex flex-col gap-8">
          {q ? <p className="text-body text-ink-600">{t('customer.search.minChars')}</p> : null}
          <section aria-labelledby="search-popular" className="flex flex-col gap-3">
            <h2 id="search-popular" className="flex items-center gap-2 text-h3 font-bold text-ink-900">
              <TrendingUp aria-hidden className="size-5 text-ink-500" />
              {t('customer.search.popular')}
            </h2>
            <ul className="flex flex-wrap gap-2">
              {t('customer.search.popularTerms')
                .split(',')
                .map((term) => term.trim())
                .filter(Boolean)
                .map((term) => (
                  <li key={term}>
                    <button
                      type="button"
                      onClick={() => {
                        setDraft(term);
                        go({ q: term });
                      }}
                      className="inline-flex h-10 items-center gap-2 rounded-full border border-border-subtle bg-surface px-4 text-body font-semibold text-ink-800 shadow-e1 hover:border-brand-300 hover:text-ink-900 focus-visible:outline-2 focus-visible:outline-brand-600"
                    >
                      <Search aria-hidden className="size-4 text-ink-500" />
                      {term}
                    </button>
                  </li>
                ))}
            </ul>
          </section>
          <section aria-labelledby="search-cuisines" className="flex flex-col gap-3">
            <h2 id="search-cuisines" className="text-h3 font-bold text-ink-900">
              {t('customer.search.browseCuisines')}
            </h2>
            <CuisineRail onChange={(code) => router.push(href(code ? `/restaurants?cuisine=${encodeURIComponent(code)}` : '/restaurants'))} />
          </section>
          <RecentRail id="search-recent" />
        </div>
      ) : search.isError ? (
        <ErrorState error={search.error} onRetry={() => search.refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label={t('customer.search.resultsFor', { q })} className="inline-flex rounded-full bg-surface-sunken p-1">
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => go({ type: item.id })}
                  className={cn(
                    'h-9 rounded-full px-4 text-caption font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
                    tab === item.id ? 'bg-surface text-ink-900 shadow-e1' : 'text-ink-600 hover:text-ink-900',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-caption font-semibold text-ink-800">
              {t('customer.search.sort')}
              <NativeSelect className="h-10 w-48" value={sort} onChange={(e) => go({ sort: e.target.value as SearchSort })}>
                {SORTS.map((s) => (
                  <option key={s} value={s}>
                    {t(`customer.search.sortBy.${s}`)}
                  </option>
                ))}
              </NativeSelect>
            </label>
          </div>
          <p className="text-body text-ink-600" aria-live="polite">
            {t('customer.search.resultsFor', { q })}
          </p>

          {search.isPending ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <RestaurantCardSkeleton key={i} />
              ))}
            </div>
          ) : hits.length === 0 ? (
            <EmptyState
              icon={<UtensilsCrossed />}
              title={t('customer.search.emptyTitle')}
              body={t('customer.search.emptyBody')}
              action={
                <Button asChild variant="outline">
                  <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
                </Button>
              }
            />
          ) : (
            <div className={cn('flex flex-col gap-8', search.isFetching && 'opacity-60')}>
              {tab !== 'dishes' && restaurants.length ? (
                <section aria-labelledby="search-restaurants" className="flex flex-col gap-3">
                  <h2 id="search-restaurants" className="text-h2 font-bold text-ink-900">
                    {t('customer.search.restaurants')}
                  </h2>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {restaurants.map((r) => (
                      <RestaurantCard key={r.id} restaurant={r} />
                    ))}
                  </div>
                </section>
              ) : null}
              {tab !== 'restaurants' && dishes.length ? (
                <section aria-labelledby="search-dishes" className="flex flex-col gap-3">
                  <h2 id="search-dishes" className="text-h2 font-bold text-ink-900">
                    {t('customer.search.dishes')}
                  </h2>
                  <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {dishes.map((d) => (
                      <li key={`${d.restaurant.id}-${d.id}`}>
                        <Link
                          href={href(`/r/${d.restaurant.slug}?item=${d.id}`)}
                          className="flex h-full flex-col gap-1 rounded-lg border border-border-subtle bg-surface p-4 shadow-e1 transition-shadow hover:shadow-e2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                        >
                          <span className="text-body-lg font-semibold text-ink-900">{nameOf(locale, d)}</span>
                          <span className="text-caption text-ink-600">{t('customer.search.dishAt', { name: d.restaurant.name })}</span>
                          <span className="tnum mt-auto pt-1 font-semibold text-ink-900">
                            {d.hasSizes ? t('customer.restaurant.from', { price: formatMoney(d.fromPriceOre, locale) }) : formatMoney(d.fromPriceOre, locale)}
                            {d.onOffer ? <OfferBadge className="ml-2 align-middle" /> : null}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
}
