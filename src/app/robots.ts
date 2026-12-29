import type { MetadataRoute } from 'next';
import { LOCALES } from '@/i18n/config';
import { SITE_URL } from '@/lib/site';

/** Private areas: signed-in customer pages, checkout, staff apps, admin and internal tools. */
const PRIVATE = ['/account', '/cart', '/checkout', '/orders', '/group', '/search', '/merchant', '/kitchen', '/delivery', '/device', '/admin', '/design-system'];

/**
 * robots.txt. Outside production every crawler is turned away, so preview and staging
 * deployments are never indexed. Pages also carry `robots: { index: false }` where it matters.
 */
export default function robots(): MetadataRoute.Robots {
  if (process.env.NEXT_PUBLIC_APP_ENV !== 'production') return { rules: { userAgent: '*', disallow: '/' } };
  const disallow = PRIVATE.flatMap((p) => [p, ...LOCALES.filter((l) => l !== 'da').map((l) => `/${l}${p}`)]);
  return { rules: { userAgent: '*', allow: '/', disallow }, sitemap: `${SITE_URL}/sitemap.xml`, host: SITE_URL };
}
