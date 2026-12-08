import { localizePath, LOCALES, type Locale } from '@/i18n/config';

/** Public origin of the web app, used for canonical URLs, the sitemap and JSON-LD. No trailing slash. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');

/** Absolute URL of a locale-free path in a locale: `absoluteUrl('en', '/r/x')` → `https://…/en/r/x`. */
export const absoluteUrl = (locale: Locale, path: string) => `${SITE_URL}${localizePath(locale, path)}`;

/** `alternates.languages` for a locale-free path: every locale plus `x-default` (Danish). */
export function languageAlternates(path: string): Record<string, string> {
  const out: Record<string, string> = Object.fromEntries(LOCALES.map((l) => [l, localizePath(l, path)]));
  out['x-default'] = localizePath('da', path);
  return out;
}
