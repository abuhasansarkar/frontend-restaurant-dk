'use client';

import Link from 'next/link';
import { Receipt } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useMyOrders } from '@/lib/customer/checkout';
import { useHref, useT } from '@/i18n/client';
import { OrderCard } from './order-card';

/** C11 — my orders, one card per checkout (newest first); details at /orders/{checkoutId}. */
export function OrderHistory() {
  const t = useT();
  const href = useHref();
  const orders = useMyOrders(true);
  const items = orders.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="flex flex-col gap-6">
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
              <OrderCard checkout={c} />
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
