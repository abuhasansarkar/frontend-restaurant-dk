'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Suspense, useEffect, type ReactNode } from 'react';
import { Bell, Heart, LogOut, MapPin, Receipt, Shield, User } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, PermissionState } from '@/components/ui/states';
import { useSession, type Session } from '@/lib/auth/session';
import { useLogout } from '@/lib/auth/use-logout';
import { cn } from '@/lib/cn';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useT } from '@/i18n/client';
import { usePublicPath } from '@/i18n/use-public-path';

const ITEMS: { href: string; label: MessageKey; icon: typeof User }[] = [
  { href: '/account/orders', label: 'customer.account.orders', icon: Receipt },
  {
    href: '/account/favourites',
    label: 'customer.account.favourites',
    icon: Heart,
  },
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
        <p className="mb-2 hidden text-caption font-semibold tracking-wide text-ink-600 uppercase lg:block">{t('customer.account.title')}</p>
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
  return (
    <>
      {session.isPending ? (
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
  return <NavList active={ITEMS.find((i) => path === i.href || path.startsWith(`${i.href}/`))?.href} />;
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
