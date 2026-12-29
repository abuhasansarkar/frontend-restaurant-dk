'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Suspense, useEffect, type ReactNode } from 'react';
import { Bell, Gift, Heart, LayoutGrid, LogOut, MapPin, Receipt, Shield, User } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, PermissionState } from '@/components/ui/states';
import { displayName, useSession, type Session } from '@/lib/auth/session';
import { useLogout } from '@/lib/auth/use-logout';
import { findActiveHref } from '@/components/shell/nav-config';
import { cn } from '@/lib/cn';
import { useHydrated } from '@/lib/use-hydrated';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useT } from '@/i18n/client';
import { usePublicPath } from '@/i18n/use-public-path';

const ITEMS: { href: string; label: MessageKey; icon: typeof User }[] = [
  { href: '/account', label: 'customer.account.overview', icon: LayoutGrid },
  { href: '/account/orders', label: 'customer.account.orders', icon: Receipt },
  {
    href: '/account/favourites',
    label: 'customer.account.favourites',
    icon: Heart,
  },
  { href: '/account/rewards', label: 'customer.account.rewards', icon: Gift },
  { href: '/account/profile', label: 'customer.account.profile', icon: User },
  {
    href: '/account/addresses',
    label: 'customer.account.addresses',
    icon: MapPin,
  },
  {
    href: '/account/notifications',
    label: 'customer.account.notifications',
    icon: Bell,
  },
  { href: '/account/privacy', label: 'customer.account.privacy', icon: Shield },
];

/**
 * Signed-in customer area (C11–C17): sub-navigation beside the page (tabs on small screens).
 * The layout always renders `children` (Next validates every segment for instant navigation);
 * each page wraps its content in `AccountGate`, which does the session check.
 */
export function AccountArea({ children }: { children: ReactNode }) {
  const t = useT();
  const logout = useLogout('/login');

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start">
      <nav aria-label={t('customer.account.title')} className="lg:sticky lg:top-20">
        <Identity />
        <Suspense fallback={<NavList />}>
          <ActiveNav />
        </Suspense>
        <button
          type="button"
          onClick={logout}
          className="mt-2 hidden h-10 w-full items-center gap-3 rounded-md px-3 text-body font-medium text-ink-800 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600 lg:flex"
        >
          <LogOut aria-hidden className="size-5" />
          {t('customer.account.logout')}
        </button>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Shows the page only to a signed-in customer; signed out → sign-in with `next`. */
export function AccountGate({ children }: { children: ReactNode }) {
  const session = useSession();
  // Another part of the page may have the session before this part hydrates; start like the server did.
  const hydrated = useHydrated();
  return (
    <>
      {!hydrated || session.isPending ? (
        <Skeleton className="h-64 rounded-lg" />
      ) : session.isError ? (
        <ErrorState error={session.error} onRetry={() => session.refetch()} />
      ) : !session.data ? (
        <>
          <Skeleton className="h-64 rounded-lg" />
          <Suspense>
            <ToLogin />
          </Suspense>
        </>
      ) : session.data.user.kind !== 'person' ? (
        <PermissionState variant="section" />
      ) : (
        children
      )}
    </>
  );
}

/** The signed-in customer; only call inside AccountArea. */
export function useAccount(): Session['user'] {
  return useSession().data!.user;
}

function ToLogin() {
  const router = useRouter();
  const href = useHref();
  const path = usePublicPath();
  useEffect(() => {
    router.replace(href(`/login?next=${encodeURIComponent(path)}`));
  }, [router, href, path]);
  return null;
}

function ActiveNav() {
  const path = usePublicPath();
  return (
    <NavList
      active={findActiveHref(
        ITEMS.map((i) => i.href),
        path,
      )}
    />
  );
}

/** Whose account this is, above the side menu on large screens. */
function Identity() {
  const session = useSession();
  const hydrated = useHydrated();
  if (!hydrated || !session.data) return null;
  const name = displayName(session.data);
  return (
    <div className="mb-3 hidden items-center gap-3 border-b border-border-subtle px-3 pb-4 lg:flex">
      <Avatar name={name} />
      <div className="min-w-0">
        <p className="truncate text-body font-semibold text-ink-900">{name}</p>
        {session.data.user.email && session.data.user.email !== name ? <p className="truncate text-caption text-ink-600">{session.data.user.email}</p> : null}
      </div>
    </div>
  );
}

function NavList({ active }: { active?: string }) {
  const t = useT();
  const href = useHref();
  return (
    <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:px-0">
      {ITEMS.map(({ href: to, label, icon: Icon }) => (
        <li key={to} className="shrink-0">
          <Link
            href={href(to)}
            aria-current={active === to ? 'page' : undefined}
            className={cn(
              'flex h-10 items-center gap-3 rounded-md px-3 text-body font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-brand-600',
              active === to ? 'bg-brand-100 font-semibold text-brand-900' : 'text-ink-800 hover:bg-surface-sunken',
            )}
          >
            <Icon aria-hidden className="size-5" />
            {t(label)}
          </Link>
        </li>
      ))}
    </ul>
  );
}
