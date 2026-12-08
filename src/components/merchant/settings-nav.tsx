'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Bell, Building2, Clock, MapPinned, Monitor, ShoppingBag, Store, type LucideIcon } from 'lucide-react';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { cn } from '@/lib/cn';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useT } from '@/i18n/client';

interface SettingsPage {
  slug: string;
  label: MessageKey;
  body: MessageKey;
  icon: LucideIcon;
  permission: string;
}

/** The restaurant's settings pages (03 §2.4); each shows only with its permission. */
export const SETTINGS_PAGES: SettingsPage[] = [
  { slug: 'profile', label: 'merchant.settings.profile', body: 'merchant.settings.profileBody', icon: Store, permission: 'restaurant.write' },
  { slug: 'hours', label: 'merchant.settings.hours', body: 'merchant.settings.hoursBody', icon: Clock, permission: 'restaurant.read' },
  { slug: 'delivery-zones', label: 'merchant.settings.zones', body: 'merchant.settings.zonesBody', icon: MapPinned, permission: 'restaurant.read' },
  { slug: 'pickup', label: 'merchant.settings.pickup', body: 'merchant.settings.pickupBody', icon: ShoppingBag, permission: 'restaurant.read' },
  { slug: 'devices', label: 'merchant.settings.devices', body: 'merchant.settings.devicesBody', icon: Monitor, permission: 'staff.read' },
  { slug: 'business', label: 'merchant.settings.business', body: 'merchant.settings.businessBody', icon: Building2, permission: 'merchant.settings.write' },
  { slug: 'notifications', label: 'merchant.settings.notifications', body: 'merchant.settings.notificationsBody', icon: Bell, permission: 'order.read' },
];

/** Tabs between the settings pages, under the page header. */
export function SettingsTabs() {
  const t = useT();
  const href = useHref();
  const pathname = usePathname();
  const { rid, can } = useMerchant();
  const pages = SETTINGS_PAGES.filter((p) => can(p.permission));
  const list = useRef<HTMLUListElement>(null);
  // On narrow screens the strip scrolls: keep the current tab in view.
  useEffect(() => {
    const current = list.current?.querySelector<HTMLElement>('[aria-current=page]');
    const strip = list.current?.parentElement;
    if (!current || !strip) return;
    const [c, n] = [current.getBoundingClientRect(), strip.getBoundingClientRect()];
    strip.scrollLeft += c.left - n.left - (n.width - c.width) / 2;
  }, [pathname]);
  return (
    <nav aria-label={t('nav.settings')} className="-mx-1 overflow-x-auto border-b border-border-subtle [scrollbar-width:none]">
      <ul ref={list} className="flex min-w-max gap-1 px-1">
        {pages.map((p) => {
          const target = href(`/merchant/${rid}/settings/${p.slug}`);
          const current = pathname.endsWith(`/settings/${p.slug}`);
          return (
            <li key={p.slug}>
              <Link
                href={target}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-body font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
                  current ? 'border-brand-700 text-ink-900' : 'border-transparent text-ink-600 hover:text-ink-900',
                )}
              >
                {t(p.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** `/merchant/[rid]/settings` — a card per settings page. */
export function SettingsHub() {
  const t = useT();
  const href = useHref();
  const { rid, can } = useMerchant();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('nav.settings')} description={t('merchant.settings.intro')} />
      <ul className="grid gap-4 md:grid-cols-2">
        {SETTINGS_PAGES.filter((p) => can(p.permission)).map((p) => (
          <li key={p.slug}>
            <Link
              href={href(`/merchant/${rid}/settings/${p.slug}`)}
              className="flex h-full items-start gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1 transition-colors hover:border-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                <p.icon aria-hidden className="size-5" />
              </span>
              <span>
                <span className="block text-body-lg font-bold text-ink-900">{t(p.label)}</span>
                <span className="block text-body text-ink-600">{t(p.body)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
