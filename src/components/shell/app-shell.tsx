'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState, type ReactNode } from 'react';
import { Bell, Menu } from 'lucide-react';
import { cn } from '@/lib/cn';
import { IconButton } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { OfflineBanner } from '@/components/ui/states';
import { localizePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/client';
import { usePublicPath } from '@/i18n/use-public-path';
import type { MessageKey } from '@/i18n/translate';
import { LanguageSwitch } from './language-switch';
import { adminNav, findActiveHref, merchantNav, type AdminRole, type NavGroup } from './nav-config';
import { ProfileMenu, type ShellUser } from './profile-menu';

/**
 * Sidebar shell for merchant and admin (02 §3.1, 04 §3):
 * sidebar 264 px (xl+) → icon rail 80 px (md–lg) → drawer (base–sm).
 */

type AreaProps =
  | { area: 'merchant'; permissions: readonly string[] }
  | { area: 'admin'; role: AdminRole };

export type AppShellProps = AreaProps & {
  user: ShellUser;
  /** Product label next to the logo, e.g. `brand.business`. */
  brandKey: MessageKey;
  /** Extra top-bar controls (merchant: live dot, pause control; admin: env badge). */
  topBarExtra?: ReactNode;
  /** Bottom of the sidebar (restaurant switcher, role badge, help). */
  sidebarFooter?: ReactNode;
  children: ReactNode;
};

type Variant = 'sidebar' | 'drawer';

function useAreaNav(props: AreaProps): { groups: NavGroup[]; base: string; rid?: string } {
  const params = useParams<{ rid?: string }>();
  if (props.area === 'admin') return { groups: adminNav(props.role), base: '' };
  const rid = params?.rid ?? '';
  return { groups: merchantNav(props.permissions), base: `/merchant/${rid}`, rid };
}

function NavList({ area, variant, onNavigate }: { area: AreaProps; variant: Variant; onNavigate?: () => void }) {
  const t = useT();
  const locale = useLocale();
  const path = usePublicPath();
  const { groups, base, rid } = useAreaNav(area);
  const allHrefs = groups.flatMap((g) => g.items.filter((i) => !i.external).map((i) => `${base}${i.href}`));
  const active = findActiveHref(allHrefs, path);
  const compact = variant === 'sidebar'; // rail below xl, labels at xl

  return (
    <nav aria-label={t('common.menu')} className="flex-1 overflow-y-auto px-3 py-2">
      {groups.map((group, gi) => (
        <div key={group.label ?? gi} className={cn(gi > 0 && 'mt-4')}>
          {group.label ? (
            <p
              className={cn(
                'mb-1 px-3 text-[0.75rem] font-semibold tracking-wide text-ink-500 uppercase',
                compact && 'sr-only xl:not-sr-only',
              )}
            >
              {t(group.label)}
            </p>
          ) : null}
          {compact && gi > 0 ? <hr aria-hidden className="mx-2 mb-2 border-border-subtle xl:hidden" /> : null}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const full = item.external ? `/kitchen/${rid ?? ''}` : `${base}${item.href}`;
              const isActive = !item.external && full === active;
              const Icon = item.icon;
              const label = t(item.label);
              return (
                <li key={item.href}>
                  <Link
                    href={localizePath(locale, full || '/')}
                    onClick={onNavigate}
                    target={item.external ? '_blank' : undefined}
                    aria-current={isActive ? 'page' : undefined}
                    title={compact ? label : undefined}
                    className={cn(
                      'relative flex h-11 items-center gap-3 rounded-md px-3 text-body font-medium text-ink-800 transition-colors hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600',
                      compact && 'justify-center xl:justify-start',
                      isActive &&
                        'bg-brand-100 font-semibold text-brand-900 before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-brand-500 hover:bg-brand-100',
                    )}
                  >
                    <Icon aria-hidden className="size-5 shrink-0" />
                    <span className={cn('truncate', compact && 'sr-only xl:not-sr-only')}>{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function NavFallback() {
  return (
    <div className="flex flex-1 flex-col gap-2 px-3 py-2" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-11" />
      ))}
    </div>
  );
}

function Wordmark({ brandKey, compact }: { brandKey: MessageKey; compact?: boolean }) {
  const t = useT();
  const name = t('brand.name');
  return (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-500 text-body-lg font-bold text-white"
      >
        {name.charAt(0)}
      </span>
      <span className={cn('truncate text-body-lg font-bold text-ink-900', compact && 'sr-only xl:not-sr-only')}>
        {t(brandKey)}
      </span>
    </span>
  );
}

export function SkipLink() {
  const t = useT();
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-md focus:bg-ink-800 focus:px-4 focus:py-2 focus:text-white"
    >
      {t('common.skipToContent')}
    </a>
  );
}

export function AppShell(props: AppShellProps) {
  const { user, brandKey, topBarExtra, sidebarFooter, children } = props;
  const area: AreaProps = props.area === 'admin' ? { area: 'admin', role: props.role } : { area: 'merchant', permissions: props.permissions };
  const t = useT();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="min-h-dvh bg-canvas">
      <SkipLink />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-20 flex-col border-r border-border-subtle bg-surface md:flex xl:w-[264px]">
        <div className="flex h-16 items-center justify-center px-5 xl:h-[72px] xl:justify-start">
          <Wordmark brandKey={brandKey} compact />
        </div>
        <Suspense fallback={<NavFallback />}>
          <NavList area={area} variant="sidebar" />
        </Suspense>
        {sidebarFooter ? <div className="hidden border-t border-border-subtle p-3 xl:block">{sidebarFooter}</div> : null}
      </aside>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" title={t(brandKey)} hideTitle className="md:hidden">
          <div className="-mx-5 -my-4 flex h-full flex-col">
            <div className="px-5 pb-2">
              <Wordmark brandKey={brandKey} />
            </div>
            <Suspense fallback={<NavFallback />}>
              <NavList area={area} variant="drawer" onNavigate={() => setDrawerOpen(false)} />
            </Suspense>
            {sidebarFooter ? <div className="border-t border-border-subtle p-3">{sidebarFooter}</div> : null}
          </div>
        </SheetContent>
      </Sheet>

      <div className="md:pl-20 xl:pl-[264px]">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border-subtle bg-surface/95 px-3 backdrop-blur md:h-16 md:px-6 xl:h-[72px] xl:px-8">
          <IconButton
            label={t('common.openMenu')}
            className="md:hidden"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu />
          </IconButton>
          <span className="md:hidden">
            <Wordmark brandKey={brandKey} compact />
          </span>
          <div className="flex-1" />
          {topBarExtra}
          <LanguageSwitch className="hidden sm:inline-flex" />
          <IconButton label={t('common.notifications')}>
            <Bell />
          </IconButton>
          <ProfileMenu
            user={user}
            profileHref={props.area === 'admin' ? undefined : '/account/profile'}
            loginPath={props.area === 'admin' ? '/admin/login' : '/login'}
          />
        </header>
        <OfflineBanner />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1600px] px-4 py-6 focus:outline-none md:px-6 xl:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
