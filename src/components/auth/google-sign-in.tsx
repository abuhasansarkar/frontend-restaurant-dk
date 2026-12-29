'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { api, API_URL } from '@/lib/api/client';
import { safeNext, type Session } from '@/lib/auth/session';
import { useCompleteSignIn } from '@/lib/auth/use-complete-sign-in';
import { useHref, useLocale, useT } from '@/i18n/client';
import type { MessageKey } from '@/i18n/translate';
import { AuthCard } from './auth-card';
import { FormError } from './form-error';

/**
 * Sign in with Google (F02 §13) or Apple (F36) for customers. The button is a plain link: the API
 * sends the browser to the provider and back, sets the session cookies and lands on `/login/google`, which loads
 * the session and finishes like any sign-in (guest cart merged, then `next`).
 */

/** Which outside sign-in providers the API has turned on. */
export function useSignInProviders() {
  return useQuery({
    queryKey: ['auth', 'providers'],
    queryFn: async () => (await api.GET('/api/v1/auth/providers')).data ?? { google: false, apple: false },
    staleTime: Infinity,
    retry: false,
  });
}

/** The `?error=` values the API redirects back with, and their messages. */
const ERRORS: Record<string, MessageKey> = {
  ...Object.fromEntries(
    (['unavailable', 'cancelled', 'failed', 'unverified', 'business', 'mismatch'] as const).map((code) => [
      `apple_${code}`,
      `auth.apple.errors.${code}` as const,
    ]),
  ),
  google_unavailable: 'auth.google.errors.unavailable',
  google_cancelled: 'auth.google.errors.cancelled',
  google_failed: 'auth.google.errors.failed',
  google_unverified: 'auth.google.errors.unverified',
  google_business: 'auth.google.errors.business',
  google_mismatch: 'auth.google.errors.mismatch',
  blocked: 'auth.google.errors.blocked',
};

/**
 * The `?error=` a Google sign-in came back with, read once. It is then taken out of the address,
 * so reloading or sharing the page does not show an old error again.
 */
function useGoogleError(): string | null {
  const params = useSearchParams();
  const [code] = useState(() => {
    const value = params.get('error');
    return value && value in ERRORS ? value : null;
  });
  useEffect(() => {
    if (!code) return;
    const query = new URLSearchParams(window.location.search);
    query.delete('error');
    const rest = query.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`);
  }, [code]);
  return code;
}

/** Google's "G" mark, in its four colours (Google brand guidelines: unchanged, on white). */
function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="size-5 shrink-0">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/** Apple's logo in black on white (Sign in with Apple guidelines). */
function AppleMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0 fill-black">
      <path d="M17.05 12.54c-.03-2.86 2.33-4.23 2.44-4.3-1.33-1.94-3.4-2.21-4.13-2.24-1.76-.18-3.43 1.03-4.32 1.03-.89 0-2.27-1.01-3.73-.98-1.92.03-3.69 1.12-4.68 2.83-1.99 3.46-.51 8.58 1.43 11.39.95 1.37 2.08 2.92 3.57 2.86 1.43-.06 1.97-.93 3.7-.93 1.73 0 2.22.93 3.73.9 1.54-.03 2.51-1.4 3.45-2.78 1.09-1.6 1.54-3.14 1.56-3.22-.03-.01-2.99-1.15-3.02-4.56zM14.2 4.14c.79-.96 1.32-2.28 1.18-3.61-1.14.05-2.52.76-3.33 1.71-.73.85-1.37 2.2-1.2 3.5 1.27.1 2.57-.65 3.35-1.6z" />
    </svg>
  );
}

/**
 * "Continue with Google" at the top of the customer sign-in and sign-up cards, then "or with
 * email". Its space is kept while the API is asked whether Google is on, so the form does not
 * jump; when Google is off nothing is shown. A Google error from `?error=` shows above it.
 */
export function GoogleSignIn({ next }: { next?: string | null }) {
  const t = useT();
  const href = useHref();
  const locale = useLocale();
  const providers = useSignInProviders();
  const error = useGoogleError();
  const [leaving, setLeaving] = useState<'google' | 'apple' | null>(null);
  // Back from Google with the browser's back button (page restored from the bfcache): ready again.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setLeaving(null);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  const alert = error ? (
    <div className="flex flex-col gap-2">
      <FormError message={t(ERRORS[error]!)} />
      {error.endsWith('_business') ? (
        <Link href={href('/merchant/login')} className="text-caption font-semibold text-brand-800 hover:underline">
          {t('auth.portal.businessLogin')}
        </Link>
      ) : null}
    </div>
  ) : null;

  // Button (3 rem) + gap (1.25 rem) + divider (1 rem), so nothing moves when it appears.
  if (providers.isPending)
    return (
      <div className="mb-5 flex flex-col gap-5">
        {alert}
        <div aria-hidden className="h-[5.25rem]" />
      </div>
    );
  if (!providers.data?.google && !providers.data?.apple) return alert ? <div className="mb-5">{alert}</div> : null;

  const params = new URLSearchParams({ locale });
  const safe = safeNext(next);
  if (safe) params.set('next', safe);

  return (
    <div className="mb-5 flex flex-col gap-5">
      {alert}
      {/* Full navigations, not fetches: the API answers with a redirect to Google or Apple. */}
      {providers.data.google ? (
        <Button asChild variant="outline" size="lg" block className="animate-fade-in">
          <a
            href={`${API_URL}/api/v1/auth/google/start?${params}`}
            onClick={() => setLeaving('google')}
            aria-busy={leaving === 'google' || undefined}
            className="gap-3"
          >
            {leaving === 'google' ? <Spinner className="size-5" /> : <GoogleMark />}
            {t('auth.google.continue')}
          </a>
        </Button>
      ) : null}
      {providers.data.apple ? (
        <Button asChild variant="outline" size="lg" block className="animate-fade-in">
          <a
            href={`${API_URL}/api/v1/auth/apple/start?${params}`}
            onClick={() => setLeaving('apple')}
            aria-busy={leaving === 'apple' || undefined}
            className="gap-3"
          >
            {leaving === 'apple' ? <Spinner className="size-5" /> : <AppleMark />}
            {t('auth.apple.continue')}
          </a>
        </Button>
      ) : null}
      <div className="flex animate-fade-in items-center gap-3 text-caption text-ink-500" role="separator">
        <span className="h-px flex-1 bg-border-subtle" />
        {t('auth.google.orEmail')}
        <span className="h-px flex-1 bg-border-subtle" />
      </div>
    </div>
  );
}

/** `/login/google`: back from Google with the session cookies set; finish signing in. */
export function GoogleSignInComplete() {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const completeSignIn = useCompleteSignIn();
  const [failed, setFailed] = useState(false);
  const [appLink, setAppLink] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (window.location.hash.startsWith('#code=')) {
      // Only the mobile app starts a sign-in that ends with a code, in the phone's browser. Hand it
      // back: the code is worthless without the secret the app kept. Browsers that open an app only
      // after a tap show the button.
      const link = `restaurantdk://login/google${window.location.hash}`;
      window.history.replaceState(null, '', window.location.pathname);
      queueMicrotask(() => setAppLink(link));
      window.location.assign(link);
      return;
    }
    api
      .GET('/api/v1/me/session')
      .then(({ data }) => {
        if (!data) throw new Error('No session');
        return completeSignIn(data as Session, next, 'customer');
      })
      .catch(() => setFailed(true));
  }, [completeSignIn, next, href, router]);

  if (appLink) {
    return (
      <AuthCard title={t('auth.google.appTitle')}>
        <div className="flex flex-col gap-5">
          <Button asChild size="lg" block>
            <a href={appLink}>{t('auth.google.openApp')}</a>
          </Button>
          <Link href={href('/login')} className="text-center text-caption font-semibold text-brand-800 hover:underline">
            {t('auth.google.backToLogin')}
          </Link>
        </div>
      </AuthCard>
    );
  }
  if (failed) {
    return (
      <AuthCard title={t('auth.google.failedTitle')}>
        <div className="flex flex-col gap-5">
          <FormError message={t('auth.google.errors.failed')} />
          <Button size="lg" block onClick={() => router.replace(href(`/login${safeNext(next) ? `?next=${encodeURIComponent(safeNext(next)!)}` : ''}`))}>
            {t('auth.google.backToLogin')}
          </Button>
          <Link href={href('/')} className="text-center text-caption font-semibold text-brand-800 hover:underline">
            {t('auth.google.home')}
          </Link>
        </div>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t('auth.google.signingIn')}>
      <div className="flex justify-center py-4">
        <Spinner label={t('common.loading')} className="size-8 text-brand-700" />
      </div>
    </AuthCard>
  );
}
