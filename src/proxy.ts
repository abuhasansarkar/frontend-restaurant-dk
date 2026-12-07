import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, LOCALES } from '@/i18n/config';

/**
 * Locale routing (docs/frontend-ui-design/11 §5).
 * - Danish has no prefix: `/cart` is served by `app/[locale]` with locale `da` (rewrite).
 * - `/da/cart` redirects to `/cart`, so each page has one canonical URL.
 * - `/en/...` passes through unchanged.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const prefixed = LOCALES.find(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`),
  );

  if (prefixed === DEFAULT_LOCALE) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(DEFAULT_LOCALE.length + 1) || '/';
    url.search = search;
    return NextResponse.redirect(url, 308);
  }

  if (prefixed) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/${DEFAULT_LOCALE}${pathname === '/' ? '' : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Skip Next internals, API routes and any file with an extension (favicon.ico, images, manifest…).
  matcher: ['/((?!_next/|api/|.*\\.[^/]+$).*)'],
};
