/** Locales (docs/frontend-ui-design/11 §5). Danish is the default and has no URL prefix. */
export const LOCALES = ['da', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'da';

export const isLocale = (value: string): value is Locale =>
  (LOCALES as readonly string[]).includes(value);

/** Intl locale tags used by the formatters. */
export const INTL_LOCALE: Record<Locale, string> = { da: 'da-DK', en: 'en-GB' };

export const TIME_ZONE = 'Europe/Copenhagen';

/**
 * Build a public URL for a path in a locale: Danish has no prefix, English is `/en/…`.
 * `path` is the locale-free path, starting with `/`.
 */
export function localizePath(locale: Locale, path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (locale === DEFAULT_LOCALE) return clean;
  return clean === '/' ? `/${locale}` : `/${locale}${clean}`;
}

/** Strip a locale prefix from a public pathname: `/en/cart` → `/cart`, `/cart` → `/cart`. */
export function stripLocale(pathname: string): string {
  for (const locale of LOCALES) {
    if (pathname === `/${locale}`) return '/';
    if (pathname.startsWith(`/${locale}/`)) return pathname.slice(locale.length + 1);
  }
  return pathname;
}
