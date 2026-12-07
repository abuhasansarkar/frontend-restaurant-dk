import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cacheLife } from 'next/cache';
import type { Schemas } from '@/lib/api/client';
import { API_URL } from '@/lib/api/client';
import { nameOf } from '@/lib/customer/localized';
import { CITIES, findCity, type City } from '@/content/cities';
import { localizePath, type Locale } from '@/i18n/config';
import { getLocale, getT } from '@/i18n/server';
import { BRAND_NAME } from '@/i18n/translate';
import { Alert } from '@/components/ui/alert';
import { CityAddress } from './city-address';
import { RestaurantCard } from './restaurant-card';

type Cuisine = Schemas['Cuisine'];
type Card = Schemas['RestaurantCard'];

async function cuisines(): Promise<Cuisine[]> {
  'use cache';
  cacheLife('days');
  const res = await fetch(`${API_URL}/api/v1/cuisines`);
  if (!res.ok) throw new Error(`cuisines ${res.status}`);
  return ((await res.json()) as { items: Cuisine[] }).items;
}

/** First page of restaurants around the city centre; cached for an hour. Throws (uncached) on failure. */
async function cityRestaurants(city: City, cuisine: string | undefined): Promise<{ items: Card[]; total: number }> {
  'use cache';
  cacheLife('hours');
  const q = new URLSearchParams({ lat: String(city.lat), lng: String(city.lng), mode: 'delivery' });
  if (cuisine) q.set('cuisine', cuisine);
  const res = await fetch(`${API_URL}/api/v1/restaurants?${q}`);
  if (!res.ok) throw new Error(`restaurants ${res.status}`);
  return (await res.json()) as { items: Card[]; total: number };
}

export const cityName = (city: City, locale: Locale) => (locale === 'en' ? city.nameEn : city.nameDa);

/** Resolve the route params, or 404 for an unknown city/cuisine. */
export async function resolveCity(params: Promise<{ city: string; cuisine?: string }>) {
  const { city: slug, cuisine: code } = await params;
  const city = findCity(slug);
  if (!city) notFound();
  let cuisine: Cuisine | undefined;
  if (code) {
    const all = await cuisines().catch(() => [] as Cuisine[]);
    cuisine = all.find((c) => c.code === code);
    if (!cuisine) notFound();
  }
  return { city, cuisine, allCuisines: cuisines };
}

/** C03 — server-rendered city (and cuisine) landing page for search engines. */
export async function CityLanding({ params }: { params: Promise<{ city: string; cuisine?: string }> }) {
  const [t, locale, resolved] = await Promise.all([getT(), getLocale(), resolveCity(params)]);
  const { city, cuisine } = resolved;
  const name = cityName(city, locale);
  const [list, all] = await Promise.all([
    cityRestaurants(city, cuisine?.code).catch(() => null),
    cuisines().catch(() => [] as Cuisine[]),
  ]);
  const title = cuisine ? t('customer.city.title', { cuisine: nameOf(locale, cuisine), city: name }) : t('customer.city.titleAll', { city: name });
  const base = `/${city.slug}`;
  const jsonLd = list
    ? {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: title,
        itemListElement: list.items.map((r, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Restaurant', name: r.name } })),
      }
    : null;

  return (
    <div className="flex flex-col gap-8">
      <nav aria-label="Breadcrumb" className="text-caption text-ink-600">
        <Link href={localizePath(locale, '/')} className="hover:underline">
          {t('customer.city.home')}
        </Link>{' '}
        /{' '}
        {cuisine ? (
          <>
            <Link href={localizePath(locale, base)} className="hover:underline">
              {name}
            </Link>{' '}
            / <span aria-current="page">{nameOf(locale, cuisine)}</span>
          </>
        ) : (
          <span aria-current="page">{name}</span>
        )}
      </nav>
      <header className="flex flex-col gap-3">
        <h1 className="text-display font-bold text-ink-900">{title}</h1>
        {list ? <p className="max-w-2xl text-body-lg text-ink-600">{t('customer.city.intro', { count: list.total, city: name, brand: BRAND_NAME })}</p> : null}
        <CityAddress cuisine={cuisine?.code} />
      </header>

      {!list ? (
        <Alert tone="warning">{t('customer.errors.serviceDown')}</Alert>
      ) : list.items.length === 0 ? (
        <p className="text-body text-ink-600">{t('customer.city.noRestaurants')}</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {list.items.map((r) => (
            <RestaurantCard key={r.id} restaurant={r} hideFees />
          ))}
        </div>
      )}

      {all.length ? (
        <section aria-labelledby="city-cuisines" className="flex flex-col gap-3">
          <h2 id="city-cuisines" className="text-h2 font-bold text-ink-900">
            {t('customer.city.popular', { city: name })}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {all.map((c) => (
              <li key={c.code}>
                <Link
                  href={localizePath(locale, `${base}/${c.code}`)}
                  aria-current={c.code === cuisine?.code ? 'page' : undefined}
                  className="inline-flex h-9 items-center rounded-full border border-border-subtle bg-surface px-3 text-caption font-semibold text-ink-800 hover:bg-surface-sunken aria-[current=page]:border-ink-900 aria-[current=page]:bg-ink-900 aria-[current=page]:text-white"
                >
                  {nameOf(locale, c)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="other-cities" className="flex flex-col gap-3">
        <h2 id="other-cities" className="text-h2 font-bold text-ink-900">
          {t('customer.city.otherCities')}
        </h2>
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {CITIES.filter((c) => c.slug !== city.slug).map((c) => (
            <li key={c.slug}>
              <Link href={localizePath(locale, cuisine ? `/${c.slug}/${cuisine.code}` : `/${c.slug}`)} className="text-body text-brand-800 hover:underline">
                {cuisine ? t('customer.city.title', { cuisine: nameOf(locale, cuisine), city: cityName(c, locale) }) : cityName(c, locale)}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {jsonLd ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      ) : null}
    </div>
  );
}

export async function cityMetadata(params: Promise<{ city: string; cuisine?: string }>) {
  const [t, locale, { city, cuisine }] = await Promise.all([getT(), getLocale(), resolveCity(params)]);
  const name = cityName(city, locale);
  const title = cuisine ? t('customer.city.title', { cuisine: nameOf(locale, cuisine), city: name }) : t('customer.city.titleAll', { city: name });
  return { title, alternates: { canonical: localizePath(locale, cuisine ? `/${city.slug}/${cuisine.code}` : `/${city.slug}`) } };
}
