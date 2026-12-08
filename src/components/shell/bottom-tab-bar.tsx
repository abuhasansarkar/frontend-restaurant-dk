'use client';

import Link from 'next/link';
import { Suspense } from 'react';
import { cn } from '@/lib/cn';
import { localizePath } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/client';
import { usePublicPath } from '@/i18n/use-public-path';
import { CUSTOMER_TABS, DRIVER_TABS, findActiveHref, type NavItem } from './nav-config';

const TAB_SETS = { customer: CUSTOMER_TABS, driver: DRIVER_TABS } as const;

function Tabs({ items, active }: { items: NavItem[]; active?: string }) {
  const t = useT();
  const locale = useLocale();
  return (
    <ul className="grid h-16" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = item.href === active;
        return (
          <li key={item.href}>
            <Link
              href={localizePath(locale, item.href)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex h-full flex-col items-center justify-center gap-1 text-[0.75rem] font-medium text-ink-600 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600',
                isActive && 'font-semibold text-brand-800',
              )}
            >
              <Icon aria-hidden className="size-6" />
              {t(item.label)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Mobile bottom navigation, 64 px plus the safe area (02 §3.4). Hidden on paths starting with
 * one of `hideOn` (checkout has its own sticky action bar).
 */
export function BottomTabBar({ set, className, hideOn = [] }: { set: keyof typeof TAB_SETS; className?: string; hideOn?: string[] }) {
  const items = TAB_SETS[set];
  return (
    <Suspense fallback={<TabNav items={[...items]} className={className} />}>
      <ActiveTabs items={[...items]} className={className} hideOn={hideOn} />
    </Suspense>
  );
}

function TabNav({ items, active, className }: { items: NavItem[]; active?: string; className?: string }) {
  const t = useT();
  return (
    <nav
      aria-label={t('common.menu')}
      className={cn('fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-surface pb-[env(safe-area-inset-bottom)]', className)}
    >
      <Tabs items={items} active={active} />
    </nav>
  );
}

/** Reads the pathname, so it only renders inside the Suspense boundary above. */
function ActiveTabs({ items, className, hideOn }: { items: NavItem[]; className?: string; hideOn: string[] }) {
  const path = usePublicPath();
  if (hideOn.some((p) => path === p || path.startsWith(`${p}/`))) return null;
  return (
    <TabNav
      items={items}
      className={className}
      active={findActiveHref(
        items.map((i) => i.href),
        path,
      )}
    />
  );
}
