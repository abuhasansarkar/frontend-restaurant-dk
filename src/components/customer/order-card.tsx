'use client';

import Link from 'next/link';
import { Bike, ChevronRight, ShoppingBag } from 'lucide-react';
import { StatusChip } from '@/components/ui/status-chip';
import { FINAL_STATUSES, type MyCheckout } from '@/lib/customer/checkout';
import { nameOf } from '@/lib/customer/localized';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';
import { ReorderButton } from './reorder-button';

/** One checkout in the account pages: what was ordered where, its status, and "order again". */
export function OrderCard({
  checkout: c,
  headingLevel: Heading = 'h2',
}: {
  checkout: MyCheckout;
  /** `h3` when the cards stand under a section heading. */
  headingLevel?: 'h2' | 'h3';
}) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const active = c.orders.some((o) => !FINAL_STATUSES.has(o.status));

  return (
    <article className="relative rounded-lg border border-border-subtle bg-surface shadow-e1 transition-shadow hover:shadow-e2">
      <ul className="divide-y divide-border-subtle">
        {c.orders.map((o) => {
          const Icon = o.fulfilment === 'delivery' ? Bike : ShoppingBag;
          return (
            <li key={o.id} className="flex items-start gap-3 p-4">
              <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-800">
                <Icon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Heading className="text-body-lg font-semibold text-ink-900">{o.restaurant.name}</Heading>
                  <StatusChip domain="order" value={o.status} size="sm" live={!FINAL_STATUSES.has(o.status)} />
                </div>
                <p className="mt-0.5 line-clamp-2 text-body text-ink-700">{o.items.map((i) => `${i.qty} × ${nameOf(locale, i)}`).join(', ')}</p>
                {FINAL_STATUSES.has(o.status) ? (
                  <ReorderButton orderId={o.id} restaurant={o.restaurant.name} variant="outline" size="sm" className="relative z-10 mt-3" />
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border-subtle px-4 py-3 text-caption text-ink-600">
        <span className="min-w-0 flex-1">
          {c.orders.length > 1
            ? t('customer.order.meta', { date: formatDateTime(c.createdAt, locale), count: c.orders.length })
            : formatDateTime(c.createdAt, locale)}
        </span>
        <span className="tnum text-body font-semibold text-ink-900">{formatMoney(c.totalOre, locale)}</span>
        {/* The whole card opens the order; the buttons above sit on top of this link. */}
        <Link
          href={href(`/orders/${c.id}`)}
          className="inline-flex items-center gap-0.5 font-semibold text-brand-800 after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand-600"
        >
          {t(active ? 'customer.overview.follow' : 'customer.history.details')}
          <span className="sr-only">: {c.orders.map((o) => o.restaurant.name).join(', ')}</span>
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </footer>
    </article>
  );
}
