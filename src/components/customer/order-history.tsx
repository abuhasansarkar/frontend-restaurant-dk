'use client';

import Link from 'next/link';
import { ChevronRight, Receipt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { RequireSession } from '@/components/auth/require-session';
import { useMyOrders } from '@/lib/customer/checkout';
import { formatDateTime, formatMoney } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';

/** C11 — my orders, one card per checkout (newest first); details at /orders/{checkoutId}. */
export function OrderHistory() {
  return (
    <RequireSession loginPath="/login" allow={(s) => s.user.kind === 'person'}>
      <History />
    </RequireSession>
  );
}

function History() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const orders = useMyOrders(true);
  const items = orders.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="text-h1 font-bold text-ink-900">{t('customer.history.title')}</h1>
      {orders.isPending ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 rounded-lg" />
          ))}
        </div>
      ) : orders.isError ? (
        <ErrorState error={orders.error} onRetry={() => orders.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Receipt />}
          title={t('customer.history.emptyTitle')}
          body={t('customer.history.emptyBody')}
          action={
            <Button asChild>
              <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((c) => (
            <li key={c.id}>
              <Link
                href={href(`/orders/${c.id}`)}
                className="flex items-center gap-4 rounded-lg border border-border-subtle bg-surface p-4 shadow-e1 transition-shadow hover:shadow-e2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <p className="text-caption text-ink-600">
                    {t('customer.order.meta', { date: formatDateTime(c.createdAt, locale), count: c.orders.length })}
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {c.orders.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink-900">{o.restaurant.name}</span>
                        <StatusChip domain="order" value={o.status} size="sm" />
                      </li>
                    ))}
                  </ul>
                </div>
                <span className="tnum text-body font-semibold text-ink-900">{formatMoney(c.totalOre, locale)}</span>
                <ChevronRight aria-hidden className="size-5 text-ink-500" />
                <span className="sr-only">{t('customer.history.details')}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {orders.hasNextPage ? (
        <Button variant="outline" className="self-center" loading={orders.isFetchingNextPage} onClick={() => orders.fetchNextPage()}>
          {t('customer.history.loadMore')}
        </Button>
      ) : null}
    </div>
  );
}
