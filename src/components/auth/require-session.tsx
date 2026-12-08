'use client';

import { useRouter } from 'next/navigation';
import { Suspense, useEffect, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState, PermissionState } from '@/components/ui/states';
import { Spinner } from '@/components/ui/spinner';
import { useSession, type Session } from '@/lib/auth/session';
import { useLogout } from '@/lib/auth/use-logout';
import { useHref, useT } from '@/i18n/client';
import { usePublicPath } from '@/i18n/use-public-path';

export function FullPageLoading({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const t = useT();
  return (
    <div
      className={
        tone === 'dark'
          ? 'flex min-h-dvh items-center justify-center bg-kds-bg text-kds-text'
          : 'flex min-h-dvh items-center justify-center bg-canvas text-brand-700'
      }
    >
      <Spinner label={t('auth.guard.checking')} className="size-8" />
    </div>
  );
}

export function RedirectToLogin({ loginPath }: { loginPath: string }) {
  const router = useRouter();
  const href = useHref();
  const path = usePublicPath();
  useEffect(() => {
    router.replace(href(`${loginPath}?next=${encodeURIComponent(path)}`));
  }, [router, href, loginPath, path]);
  return null;
}

export interface RequireSessionProps {
  /** Sign-in page for this area (locale-free). */
  loginPath: string;
  /** Whether this session may use the area. */
  allow: (session: Session) => boolean;
  children: ReactNode | ((session: Session) => ReactNode);
  tone?: 'light' | 'dark';
}

/**
 * Client-side gate for signed-in areas. Signed out → the area's sign-in page with `?next=`;
 * signed in without access → PermissionState with a "switch account" action.
 * The API still enforces every permission; this only decides what to show.
 */
export function RequireSession({ loginPath, allow, children, tone }: RequireSessionProps) {
  const t = useT();
  const session = useSession();
  const logout = useLogout(loginPath);

  if (session.isPending) return <FullPageLoading tone={tone} />;
  if (session.isError) {
    return (
      <main id="main" className="min-h-dvh bg-canvas px-4">
        <ErrorState error={session.error} onRetry={() => session.refetch()} variant="page" />
      </main>
    );
  }
  if (!session.data) {
    return (
      <>
        <FullPageLoading tone={tone} />
        <Suspense>
          <RedirectToLogin loginPath={loginPath} />
        </Suspense>
      </>
    );
  }
  if (!allow(session.data)) {
    return (
      <main id="main" className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4">
        <PermissionState />
        <Button variant="outline" onClick={logout}>
          {t('auth.guard.switchAccount')}
        </Button>
      </main>
    );
  }
  return <>{typeof children === 'function' ? children(session.data) : children}</>;
}
