import type { MetadataRoute } from 'next';
import { CITIES } from '@/content/cities';
import { sitemapRestaurants } from '@/lib/customer/seo';
import { absoluteUrl } from '@/lib/site';
import { LOCALES } from '@/i18n/config';

/** Public, indexable pages only; account, checkout, staff and admin areas are excluded (see robots.ts). */
const STATIC: { path: string; priority: number; changeFrequency: 'daily' | 'weekly' | 'monthly' }[] = [
  { path: '/', priority: 1, changeFrequency: 'daily' },
  { path: '/restaurants', priority: 0.8, changeFrequency: 'daily' },
  { path: '/help', priority: 0.4, changeFrequency: 'monthly' },
  { path: '/allergens-info', priority: 0.3, changeFrequency: 'monthly' },
  { path: '/terms', priority: 0.2, changeFrequency: 'monthly' },
  { path: '/privacy', priority: 0.2, changeFrequency: 'monthly' },
  { path: '/cookies', priority: 0.2, changeFrequency: 'monthly' },
];

/** One entry per page in Danish (canonical, no prefix) with every language as an alternate. */
const entry = (path: string, priority: number, changeFrequency: 'daily' | 'weekly' | 'monthly'): MetadataRoute.Sitemap[number] => ({
  url: absoluteUrl('da', path),
  changeFrequency,
  priority,
  alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, absoluteUrl(l, path)])) },
});

/**
 * sitemap.xml: static pages, city landings (C03), city × cuisine landings that have restaurants,
 * and every restaurant page (C04) found around the cities. Regenerated hourly (cached reads in seo.ts).
 * If the API is down the dynamic part is left out rather than failing the whole sitemap.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const byCity = await sitemapRestaurants(CITIES).catch(() => ({}) as Awaited<ReturnType<typeof sitemapRestaurants>>);
  const out = STATIC.map((s) => entry(s.path, s.priority, s.changeFrequency));
  const restaurants = new Set<string>();
  for (const city of CITIES) {
    out.push(entry(`/${city.slug}`, 0.7, 'daily'));
    const list = byCity[city.slug] ?? [];
    for (const code of new Set(list.flatMap((r) => r.cuisines))) out.push(entry(`/${city.slug}/${code}`, 0.6, 'daily'));
    for (const r of list) restaurants.add(r.slug);
  }
  for (const slug of restaurants) out.push(entry(`/r/${slug}`, 0.9, 'daily'));
  return out;
}
