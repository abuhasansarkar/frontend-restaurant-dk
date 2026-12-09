'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Banknote, Bike, Building2, ChefHat, Clock, Percent, Printer, ShieldCheck, ShoppingBag, Store, User, Users, type LucideIcon } from 'lucide-react';
import { api } from '@/lib/api/client';
import { cn } from '@/lib/cn';
import { ApiImage } from '@/lib/customer/api-image';
import { useT } from '@/i18n/client';
import type { MessageKey } from '@/i18n/translate';
import { AuthCardBare } from './auth-card';

/**
 * Two-part sign-in / sign-up frame: a picture or overview on the left, the form on the right.
 * Below `lg` only the form shows (the overview would push it below the fold on a phone).
 */
export function AuthSplit({ aside, children }: { aside: ReactNode; children: ReactNode }) {
  return (
    <div className="grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-e2 lg:grid-cols-2">
      <div className="relative hidden lg:block">{aside}</div>
      <div className="flex items-center justify-center px-5 py-8 sm:px-10 sm:py-12">
        <AuthCardBare.Provider value>{children}</AuthCardBare.Provider>
      </div>
    </div>
  );
}

export type Portal = 'customer' | 'merchant' | 'admin';

const BADGES: Record<Portal, { icon: LucideIcon; label: MessageKey; className: string }> = {
  customer: { icon: User, label: 'auth.portal.customer', className: 'bg-brand-50 text-brand-900 ring-brand-200' },
  merchant: { icon: Store, label: 'auth.portal.merchant', className: 'bg-ink-800 text-white ring-ink-800' },
  admin: { icon: ShieldCheck, label: 'auth.portal.admin', className: 'bg-info-tint text-info-ink ring-info/30' },
};

/** Says which kind of account a sign-in page is for. */
export function PortalBadge({ portal, className }: { portal: Portal; className?: string }) {
  const t = useT();
  const { icon: Icon, label, className: tone } = BADGES[portal];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-caption font-semibold ring-1 ring-inset', tone, className)}>
      <Icon aria-hidden className="size-3.5" />
      {t(label)}
    </span>
  );
}

function Point({ icon: Icon, title, body, dark }: { icon: LucideIcon; title: string; body: string; dark?: boolean }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', dark ? 'bg-white/10 text-brand-200' : 'bg-brand-100 text-brand-800')}
      >
        <Icon className="size-4.5" />
      </span>
      <span>
        <span className={cn('block text-body font-semibold', dark ? 'text-white' : 'text-ink-900')}>{title}</span>
        <span className={cn('block text-caption', dark ? 'text-white/75' : 'text-ink-600')}>{body}</span>
      </span>
    </li>
  );
}

/** Copenhagen centre: a few live restaurants with a cover picture for the customer panel. */
const SHOWCASE_AT = { lat: 55.6761, lng: 12.5683 };

function useShowcase() {
  return useQuery({
    queryKey: ['auth-showcase'],
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data } = await api.GET('/api/v1/restaurants', { params: { query: { ...SHOWCASE_AT, mode: 'delivery' } } });
      return (data?.items ?? []).filter((r) => r.cover).slice(0, 4);
    },
  });
}

/** Customer login / sign-up: real restaurants from the platform and what ordering here means. */
export function CustomerShowcase() {
  const t = useT();
  const showcase = useShowcase();
  const items = showcase.data ?? [];
  return (
    <div className="flex h-full flex-col gap-8 bg-ink-900 p-10 text-white">
      <div>
        <p className="text-caption font-semibold tracking-wide text-brand-200 uppercase">{t('auth.showcase.customer.kicker')}</p>
        <p className="mt-2 text-h2 font-bold text-balance">{t('auth.showcase.customer.title')}</p>
      </div>
      <div className="grid grid-cols-2 gap-3" aria-hidden={items.length === 0}>
        {items.length > 0
          ? items.map((r) => (
              <figure key={r.id} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-white/5">
                <ApiImage image={r.cover} size="card" alt="" className="size-full" loading="eager" />
                <figcaption className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-3 pt-6 pb-2 text-caption font-semibold">
                  {r.name}
                </figcaption>
              </figure>
            ))
          : Array.from({ length: 4 }, (_, i) => (
              <div
                key={i}
                className={cn(
                  'aspect-[4/3] rounded-xl',
                  i % 3 === 0 ? 'bg-brand-500/80' : i % 3 === 1 ? 'bg-white/10' : 'bg-brand-800/70',
                  showcase.isPending && 'animate-pulse',
                )}
              />
            ))}
      </div>
      <ul className="mt-auto flex flex-col gap-4">
        <Point dark icon={ShoppingBag} title={t('auth.showcase.customer.p1')} body={t('auth.showcase.customer.p1Body')} />
        <Point dark icon={Banknote} title={t('auth.showcase.customer.p2')} body={t('auth.showcase.customer.p2Body')} />
        <Point dark icon={Clock} title={t('auth.showcase.customer.p3')} body={t('auth.showcase.customer.p3Body')} />
      </ul>
    </div>
  );
}

/** Business login / sign-up: what the back office gives an owner, or the steps to get started. */
export function BusinessShowcase({ mode }: { mode: 'login' | 'register' }) {
  const t = useT();
  return (
    <div className="flex h-full flex-col justify-center gap-8 bg-brand-50 p-10">
      <div>
        <p className="text-caption font-semibold tracking-wide text-brand-800 uppercase">{t('auth.showcase.business.kicker')}</p>
        <p className="mt-2 text-h2 font-bold text-balance text-ink-900">
          {t(mode === 'login' ? 'auth.showcase.business.title' : 'auth.showcase.business.registerTitle')}
        </p>
        <p className="mt-2 text-body text-ink-600">{t('auth.showcase.business.lead')}</p>
      </div>
      {mode === 'login' ? (
        <ul className="flex flex-col gap-4">
          <Point icon={Building2} title={t('auth.showcase.business.p1')} body={t('auth.showcase.business.p1Body')} />
          <Point icon={Users} title={t('auth.showcase.business.p2')} body={t('auth.showcase.business.p2Body')} />
          <Point icon={ChefHat} title={t('auth.showcase.business.p3')} body={t('auth.showcase.business.p3Body')} />
          <Point icon={Bike} title={t('auth.showcase.business.p4')} body={t('auth.showcase.business.p4Body')} />
        </ul>
      ) : (
        <ol className="flex flex-col gap-4">
          {(['s1', 's2', 's3', 's4'] as const).map((step, i) => (
            <li key={step} className="flex gap-3">
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-700 text-body font-bold text-white">
                {i + 1}
              </span>
              <span>
                <span className="block text-body font-semibold text-ink-900">{t(`auth.showcase.business.${step}`)}</span>
                <span className="block text-caption text-ink-600">{t(`auth.showcase.business.${step}Body`)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        {[
          { icon: Percent, key: 'auth.showcase.business.chip1' as const },
          { icon: Printer, key: 'auth.showcase.business.chip2' as const },
          { icon: Store, key: 'auth.showcase.business.chip3' as const },
        ].map(({ icon: Icon, key }) => (
          <span
            key={key}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-caption font-semibold text-ink-800 ring-1 ring-border-subtle"
          >
            <Icon aria-hidden className="size-3.5 text-brand-700" />
            {t(key)}
          </span>
        ))}
      </div>
    </div>
  );
}
