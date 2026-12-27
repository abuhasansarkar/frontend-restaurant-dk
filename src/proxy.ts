import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, LOCALES } from '@/i18n/config';
import { isKnownPath } from '@/lib/routes';

/**
 * Locale routing (docs/frontend-ui-design/11 §5).
 * - Danish has no prefix: `/cart` is served by `app/[locale]` with locale `da` (rewrite).
 * - `/da/cart` redirects to `/cart`, so each page has one canonical URL.
 * - `/en/...` passes through unchanged.
 * - A path whose first segment is neither a page nor a city is rewritten to `/{locale}/404`, so it
 *   gets a real 404 status. Pages that 404 after streaming starts keep a 200 with a noindex tag.
 */
const PSP_ONBOARDING_RETURN = /^\/merchant\/restaurants\/([0-9a-f-]{36})\/payments\/?$/i;

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const prefixed = LOCALES.find((locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`));

  if (prefixed === DEFAULT_LOCALE) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(DEFAULT_LOCALE.length + 1) || '/';
    url.search = search;
    return NextResponse.redirect(url, 308);
  }

  const locale = prefixed ?? DEFAULT_LOCALE;
  const rest = prefixed ? pathname.slice(prefixed.length + 1) || '/' : pathname;

  // The payment provider sends an owner back to the API's own path for the restaurant
  // (`/merchant/restaurants/{id}/payments?onboarding=return`, F25): open the M18 page.
  const onboarding = PSP_ONBOARDING_RETURN.exec(rest);
  if (onboarding) {
    const url = request.nextUrl.clone();
    url.pathname = `${prefixed ? `/${prefixed}` : ''}/merchant/${onboarding[1]}/payments/account`;
    url.search = '?onboarding=return';
    return NextResponse.redirect(url, 307);
  }
  if (!isKnownPath(rest)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}/404`;
    return NextResponse.rewrite(url);
  }

  if (prefixed) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = `/${DEFAULT_LOCALE}${pathname === '/' ? '' : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Skip Next internals, API routes and any file with an extension (favicon.ico, images, manifest…).
  matcher: ['/((?!_next/|api/|\\.well-known/|.*\\.[^/]+$).*)'],
};
