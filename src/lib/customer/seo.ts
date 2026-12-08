import 'server-only';
import { cacheLife } from 'next/cache';
import { API_URL } from '@/lib/api/client';
import type { Locale } from '@/i18n/config';
import { absoluteUrl } from '@/lib/site';
import { descriptionOf, nameOf } from './localized';
import type { PublicRestaurant } from './menu';

/**
 * Server-side reads of public data for metadata, JSON-LD and the sitemap.
 * Cached for an hour; a missing restaurant is `null`, any other failure throws (and is not cached).
 */
export async function publicRestaurant(slug: string): Promise<PublicRestaurant | null> {
  'use cache';
  cacheLife('hours');
  const res = await fetch(`${API_URL}/api/v1/restaurants/${encodeURIComponent(slug)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`restaurant ${res.status}`);
  return (await res.json()) as PublicRestaurant;
}

interface SitemapRestaurant {
  slug: string;
  cuisines: string[];
}

/**
 * Restaurants listed around each city centre, for the sitemap. The API has no "all restaurants"
 * listing, so this walks the discovery pages (delivery and pickup) of every city, up to a cap.
 * Returns the restaurants per city slug, de-duplicated across modes.
 */
export async function sitemapRestaurants(cities: { slug: string; lat: number; lng: number }[]): Promise<Record<string, SitemapRestaurant[]>> {
  'use cache';
  cacheLife('hours');
  const MAX_PAGES = 10;
  const out: Record<string, SitemapRestaurant[]> = {};
  for (const city of cities) {
    const seen = new Map<string, SitemapRestaurant>();
    for (const mode of ['delivery', 'pickup'] as const) {
      let cursor: string | null = null;
      for (let page = 0; page < MAX_PAGES; page++) {
        const q = new URLSearchParams({ lat: String(city.lat), lng: String(city.lng), mode });
        if (cursor) q.set('cursor', cursor);
        const res = await fetch(`${API_URL}/api/v1/restaurants?${q}`);
        if (!res.ok) throw new Error(`restaurants ${res.status}`);
        const body = (await res.json()) as { items: { slug: string; cuisines: { code: string }[] }[]; nextCursor: string | null };
        for (const r of body.items) seen.set(r.slug, { slug: r.slug, cuisines: r.cuisines.map((c) => c.code) });
        cursor = body.nextCursor;
        if (!cursor) break;
      }
    }
    out[city.slug] = [...seen.values()];
  }
  return out;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** schema.org `Restaurant` for C04 (docs/frontend-ui-design/pages/customer/C04 §8). */
export function restaurantJsonLd(r: PublicRestaurant, locale: Locale) {
  const image = r.cover?.full.webp ?? r.logo?.full.webp;
  // Hours that apply to both services, or to delivery when the restaurant only lists per-service hours.
  const hours = r.openingHours.filter((h) => h.service === 'all' || h.service === 'delivery');
  return {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    '@id': absoluteUrl('da', `/r/${r.slug}`),
    name: r.name,
    url: absoluteUrl(locale, `/r/${r.slug}`),
    description: descriptionOf(locale, r) ?? undefined,
    image: image ?? undefined,
    telephone: r.phone ?? undefined,
    servesCuisine: r.cuisines.map((c) => nameOf(locale, c)),
    hasMenu: absoluteUrl(locale, `/r/${r.slug}`),
    acceptsReservations: false,
    address: r.address
      ? { '@type': 'PostalAddress', streetAddress: r.address.street, postalCode: r.address.postcode, addressLocality: r.address.city, addressCountry: 'DK' }
      : undefined,
    geo: r.location ? { '@type': 'GeoCoordinates', latitude: r.location.lat, longitude: r.location.lng } : undefined,
    aggregateRating:
      r.rating && r.rating.count > 0 ? { '@type': 'AggregateRating', ratingValue: r.rating.average, reviewCount: r.rating.count, bestRating: 5 } : undefined,
    openingHoursSpecification: hours.length
      ? hours.map((h) => ({
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: `https://schema.org/${DAYS[h.weekday - 1]}`,
          opens: h.opensAt,
          closes: h.closesAt === '24:00' ? '23:59' : h.closesAt,
        }))
      : undefined,
  };
}

/** `JSON.stringify` safe to inline in a `<script>` (no `</script>` break-out). */
export const jsonLdScript = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');
