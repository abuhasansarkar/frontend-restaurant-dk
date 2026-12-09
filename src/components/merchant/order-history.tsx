'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { StatCard } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/field';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/lib/use-debounced';
import { formatDate, formatMoney, formatTime } from '@/lib/format';
import {
  businessDay,
  FINAL_STATUSES,
  itemCount,
  shortName,
  useActiveOrders,
  useCompletedOrders,
  useRestaurantRoom,
  type MerchantOrder,
} from '@/lib/merchant/orders';
import { useHref, useLocale, useT } from '@/i18n/client';
import { FulfilmentTag } from './order-ticket';

type Range = 'today' | 'yesterday' | 'week' | 'month';
type Payment = 'all' | 'cash' | 'online';
/** Payment filter groups → the API's `payment` method list. */
const PAYMENT_GROUPS: Record<Exclude<Payment, 'all'>, string> = {
  cash: 'pay_on_delivery,pay_at_pickup',
  online: 'online_card,online_mobilepay',
};
type Tab = 'all' | 'active' | 'done' | 'cancelled';
const PAGE_SIZE = 20;
const MAX_PAGES = 20; // 1 000 orders; the API pages by 50

export function rangeDays(range: Range): { from: string; to: string } {
  switch (range) {
    case 'today':
      return { from: businessDay(0), to: businessDay(0) };
    case 'yesterday':
      return { from: businessDay(-1), to: businessDay(-1) };
    case 'week':
      return { from: businessDay(-6), to: businessDay(0) };
    case 'month':
      return { from: businessDay(-29), to: businessDay(0) };
  }
}

const isDone = (o: MerchantOrder) => o.status === 'completed' || o.status === 'delivered';
const isLost = (o: MerchantOrder) => FINAL_STATUSES.has(o.status) && !isDone(o);

/** P03 — orders of a period: open ones and finished ones, searchable, with totals. */
export function OrderHistory() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid } = useMerchant();
  const [range, setRange] = useState<Range>('today');
  const [tab, setTab] = useState<Tab>('all');
  const [type, setType] = useState<'all' | 'delivery' | 'pickup'>('all');
  const [payment, setPayment] = useState<Payment>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const { from, to } = rangeDays(range);
  // Finished orders are searched on the server (no 1 000-order cap); open ones are filtered here.
  const term = useDebounced(query.trim(), 300);
  const completed = useCompletedOrders(rid, from, to, {
    ...(term.length >= 2 ? { q: term.slice(0, 80) } : {}),
    ...(type !== 'all' ? { fulfilment: type } : {}),
    ...(payment !== 'all' ? { payment: PAYMENT_GROUPS[payment] } : {}),
  });
  const active = useActiveOrders(rid);
  useRestaurantRoom(rid);

  // The list is filtered on this device, so load the whole period (capped).
  const pages = completed.data?.pages.length ?? 0;
  useEffect(() => {
    if (completed.hasNextPage && !completed.isFetchingNextPage && pages < MAX_PAGES) void completed.fetchNextPage();
  }, [completed, pages]);

  const finished = useMemo(() => completed.data?.pages.flatMap((p) => p.items) ?? [], [completed.data]);
  const open = useMemo(() => (range === 'today' ? (active.data ?? []) : []), [active.data, range]);
  const all = useMemo(() => [...open].reverse().concat(finished), [open, finished]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter(
      (o) =>
        (tab === 'all' || (tab === 'active' && !FINAL_STATUSES.has(o.status)) || (tab === 'done' && isDone(o)) || (tab === 'cancelled' && isLost(o))) &&
        (type === 'all' || o.fulfilment === type) &&
        (payment === 'all' || !o.payment || PAYMENT_GROUPS[payment].split(',').includes(o.payment.method)) &&
        (!q ||
          o.orderNumber.toLowerCase().includes(q) ||
          o.contact.name.toLowerCase().includes(q) ||
          o.contact.phone.replace(/\s/g, '').includes(q.replace(/\s/g, ''))),
    );
  }, [all, tab, type, payment, query]);
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const uncollected = finished.filter((o) => isDone(o) && o.payment?.status === 'unpaid').length;
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('nav.orderHistory')} className="mb-0" />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label={t('merchant.history.stats.total')} value={all.length} />
        <StatCard label={t('merchant.history.stats.done')} value={all.filter(isDone).length} />
        <StatCard label={t('merchant.history.stats.lost')} value={all.filter(isLost).length} />
        <StatCard label={t('merchant.history.stats.uncollected')} value={uncollected} />
      </div>

      <div role="tablist" aria-label={t('merchant.history.tabs')} className="flex gap-1 overflow-x-auto border-b border-border-subtle">
        {(['all', 'active', 'done', 'cancelled'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => reset(setTab)(k)}
            className={cn(
              '-mb-px h-11 border-b-2 px-4 text-body font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-brand-600',
              tab === k ? 'border-brand-700 text-ink-900' : 'border-transparent text-ink-600 hover:text-ink-900',
            )}
          >
            {t(`merchant.history.tab.${k}`)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="relative min-w-60 flex-1">
          <span className="sr-only">{t('merchant.history.search')}</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-500" />
          <Input type="search" value={query} onChange={(e) => reset(setQuery)(e.target.value)} placeholder={t('merchant.history.search')} className="pl-9" />
        </label>
        <label className="flex flex-col gap-1 text-caption font-semibold text-ink-800">
          {t('merchant.history.period')}
          <NativeSelect value={range} onChange={(e) => reset(setRange)(e.target.value as Range)}>
            {(['today', 'yesterday', 'week', 'month'] as const).map((r) => (
              <option key={r} value={r}>
                {t(`merchant.history.range.${r}`)}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-caption font-semibold text-ink-800">
          {t('merchant.board.type')}
          <NativeSelect value={type} onChange={(e) => reset(setType)(e.target.value as typeof type)}>
            {(['all', 'delivery', 'pickup'] as const).map((f) => (
              <option key={f} value={f}>
                {t(`merchant.board.filter.${f}`)}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-caption font-semibold text-ink-800">
          {t('merchant.history.payment')}
          <NativeSelect value={payment} onChange={(e) => reset(setPayment)(e.target.value as Payment)}>
            {(['all', 'cash', 'online'] as const).map((p) => (
              <option key={p} value={p}>
                {t(`merchant.history.paymentFilter.${p}`)}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>

      {completed.isPending ? (
        <Skeleton className="h-80 rounded-lg" />
      ) : completed.isError ? (
        <ErrorState error={completed.error} onRetry={() => completed.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('merchant.history.emptyTitle')} body={t('merchant.history.emptyBody')} />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-lg border border-border-subtle bg-surface shadow-e1 md:block">
            <table className="w-full text-left text-body">
              <caption className="sr-only">{t('nav.orderHistory')}</caption>
              <thead className="border-b border-border-subtle bg-surface-sunken text-caption text-ink-600">
                <tr>
                  {(['order', 'time', 'customer', 'type', 'items', 'amount', 'payment', 'status'] as const).map((c) => (
                    <th key={c} scope="col" className={cn('px-4 py-3 font-semibold', (c === 'amount' || c === 'items') && 'text-right')}>
                      {t(`merchant.history.col.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {pageRows.map((o) => (
                  <tr key={o.id} className="hover:bg-surface-sunken">
                    <th scope="row" className="px-4 py-3 font-semibold">
                      <Link href={href(`/merchant/${rid}/orders/${o.id}`)} className="tnum text-brand-800 underline-offset-4 hover:underline">
                        {o.orderNumber}
                      </Link>
                    </th>
                    <td className="tnum px-4 py-3 text-ink-800">
                      {range === 'today' || range === 'yesterday'
                        ? formatTime(o.createdAt, locale)
                        : `${formatDate(o.createdAt, locale)} ${formatTime(o.createdAt, locale)}`}
                    </td>
                    <td className="px-4 py-3 text-ink-900">{shortName(o.contact.name)}</td>
                    <td className="px-4 py-3">
                      <FulfilmentTag fulfilment={o.fulfilment} />
                    </td>
                    <td className="tnum px-4 py-3 text-right text-ink-800">{itemCount(o)}</td>
                    <td className="tnum px-4 py-3 text-right font-semibold text-ink-900">{formatMoney(o.totalOre, locale)}</td>
                    <td className="px-4 py-3">{o.payment ? <StatusChip domain="payment" value={o.payment.status} size="sm" /> : null}</td>
                    <td className="px-4 py-3">
                      <StatusChip domain="order" value={o.status} size="sm" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col gap-3 md:hidden">
            {pageRows.map((o) => (
              <li key={o.id}>
                <Link
                  href={href(`/merchant/${rid}/orders/${o.id}`)}
                  className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-4 shadow-e1"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="tnum font-bold text-ink-900">{o.orderNumber}</span>
                    <StatusChip domain="order" value={o.status} size="sm" />
                  </span>
                  <span className="flex items-center justify-between gap-2 text-body text-ink-800">
                    <span>
                      {shortName(o.contact.name)} · <span className="tnum">{formatTime(o.createdAt, locale)}</span>
                    </span>
                    <FulfilmentTag fulfilment={o.fulfilment} />
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="tnum font-semibold text-ink-900">{formatMoney(o.totalOre, locale)}</span>
                    {o.payment ? <StatusChip domain="payment" value={o.payment.status} size="sm" /> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
