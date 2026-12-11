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
 * Sign in with Google for customers (F02 §13). The button is a plain link: the API sends the
 * browser to Google and back, sets the session cookies and lands on `/login/google`, which loads
 * the session and finishes like any sign-in (guest cart merged, then `next`).
 */

/** Which outside sign-in providers the API has turned on. */
export function useSignInProviders() {
  return useQuery({
    queryKey: ['auth', 'providers'],
    queryFn: async () => (await api.GET('/api/v1/auth/providers')).data ?? { google: false },
    staleTime: Infinity,
    retry: false,
  });
}

/** The `?error=` values the API redirects back with, and their messages. */
const ERRORS: Record<string, MessageKey> = {
  google_unavailable: 'auth.google.errors.unavailable',
  google_cancelled: 'auth.google.errors.cancelled',
  google_failed: 'auth.google.errors.failed',
  google_unverified: 'auth.google.errors.unverified',
  google_business: 'auth.google.errors.business',
  google_mismatch: 'auth.google.errors.mismatch',
  blocked: 'auth.google.errors.blocked',
};

/** The message for a Google sign-in that came back with `?error=`, if any. */
export function useGoogleError(): string | null {
  const t = useT();
  const key = ERRORS[useSearchParams().get('error') ?? ''];
  return key ? t(key) : null;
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

/**
 * "Continue with Google" under the email form, with an "or" divider. Renders nothing until the
 * API says Google is on, so it never offers a button that cannot work.
 */
export function GoogleSignIn({ next }: { next?: string | null }) {
  const t = useT();
  const locale = useLocale();
  const providers = useSignInProviders();
  const [leaving, setLeaving] = useState(false);
  // Back from Google with the browser's back button (page restored from the bfcache): ready again.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setLeaving(false);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);
  if (!providers.data?.google) return null;

  const params = new URLSearchParams({ locale });
  const safe = safeNext(next);
  if (safe) params.set('next', safe);

  return (
    <div className="flex animate-rise-in flex-col gap-5">
      <div className="flex items-center gap-3 text-caption text-ink-500" role="separator">
        <span className="h-px flex-1 bg-border-subtle" />
        {t('auth.google.or')}
        <span className="h-px flex-1 bg-border-subtle" />
      </div>
      <Button asChild variant="outline" size="lg" block>
        {/* A full navigation, not a fetch: the API answers with a redirect to Google. */}
        <a href={`${API_URL}/api/v1/auth/google/start?${params}`} onClick={() => setLeaving(true)} aria-busy={leaving || undefined} className="gap-3">
          {leaving ? <Spinner className="size-5" /> : <GoogleMark />}
          {t('auth.google.continue')}
        </a>
      </Button>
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
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api
      .GET('/api/v1/me/session')
      .then(({ data }) => {
        if (!data) throw new Error('No session');
        return completeSignIn(data as Session, next, 'customer');
      })
      .catch(() => setFailed(true));
  }, [completeSignIn, next]);

  if (failed) {
    return (
      <AuthCard title={t('auth.google.failedTitle')}>
        <div className="flex flex-col gap-5">
          <FormError message={t('auth.google.errors.failed')} />
          <Button size="lg" block onClick={() => router.replace(href('/login'))}>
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
