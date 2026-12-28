'use client';

import { createContext, Suspense, useContext, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState, PermissionState } from '@/components/ui/states';
import { useSession, type Session } from '@/lib/auth/session';
import { useLogout } from '@/lib/auth/use-logout';
import { useHydrated } from '@/lib/use-hydrated';
import { useT } from '@/i18n/client';
import { FullPageLoading, RedirectToLogin } from './require-session';

/**
 * Guarded areas (merchant, kitchen, admin, driver) are split in two, because Next validates
 * every route segment for instant navigation and a layout must therefore always render its
 * `children`:
 * - the area's layout works out the state and publishes it (`AreaFrame`), wrapping the page in
 *   the area's shell only once access is confirmed;
 * - each page wraps its content in `AreaGate`, which shows loading, sign-in, no-access or error.
 * The API still enforces every permission; this only decides what to show.
 */
export type AreaState =
  { status: 'loading' } | { status: 'signin' } | { status: 'denied' } | { status: 'error'; error: unknown; retry: () => void } | { status: 'ready' };

interface AreaContextValue {
  state: AreaState;
  loginPath: string;
  tone: 'light' | 'dark';
}

const AreaContext = createContext<AreaContextValue>({ state: { status: 'loading' }, loginPath: '/login', tone: 'light' });

/** The session part of an area's state: signed in, and allowed by `allow`. */
export function useSessionArea(allow: (session: Session) => boolean): { state: AreaState; session: Session | null } {
  const session = useSession();
  if (session.isPending) return { state: { status: 'loading' }, session: null };
  if (session.isError) return { state: { status: 'error', error: session.error, retry: () => void session.refetch() }, session: null };
  if (!session.data) return { state: { status: 'signin' }, session: null };
  if (!allow(session.data)) return { state: { status: 'denied' }, session: session.data };
  return { state: { status: 'ready' }, session: session.data };
}

export function AreaFrame({
  state,
  loginPath,
  tone = 'light',
  shell,
  children,
}: {
  state: AreaState;
  loginPath: string;
  tone?: 'light' | 'dark';
  /** Wraps the page once access is confirmed (sidebar, top bar…). */
  shell?: (children: ReactNode) => ReactNode;
  children: ReactNode;
}) {
  return <AreaContext.Provider value={{ state, loginPath, tone }}>{state.status === 'ready' && shell ? shell(children) : children}</AreaContext.Provider>;
}

/** Page-level gate for the surrounding area (see AreaFrame). */
export function AreaGate({ children }: { children: ReactNode }) {
  const t = useT();
  const { state, loginPath, tone } = useContext(AreaContext);
  const logout = useLogout(loginPath);
  // The layout may know the session before this page hydrates; start like the server did.
  const hydrated = useHydrated();

  if (!hydrated) return <FullPageLoading tone={tone} />;
  switch (state.status) {
    case 'ready':
      return <>{children}</>;
    case 'loading':
      return <FullPageLoading tone={tone} />;
    case 'signin':
      return (
        <>
          <FullPageLoading tone={tone} />
          <Suspense>
            <RedirectToLogin loginPath={loginPath} />
          </Suspense>
        </>
      );
    case 'error':
      return (
        <main id="main" className="min-h-dvh bg-canvas px-4">
          <ErrorState error={state.error} onRetry={state.retry} variant="page" />
        </main>
      );
    case 'denied':
      return (
        <main id="main" className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4">
          <PermissionState />
          <Button variant="outline" onClick={logout}>
            {t('auth.guard.switchAccount')}
          </Button>
        </main>
      );
  }
}
