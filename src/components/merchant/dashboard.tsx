'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, Receipt, ShoppingBasket, Star, Wallet } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { api } from '@/lib/api/client';
import { cn } from '@/lib/cn';
import { formatDate, formatMoney, formatNumber, formatPercent, formatTime } from '@/lib/format';
import { reportDay, shortName, useActiveOrders, useMerchantRestaurant, useRestaurantRoom } from '@/lib/merchant/orders';
import { useShifts } from '@/lib/merchant/delivery';
import { useHref, useLocale, useT } from '@/i18n/client';
import { FulfilmentTag } from './order-ticket';

type Period = 'today' | 'week' | 'month';
const DAYS: Record<Period, number> = { today: 1, week: 7, month: 30 };
const PERIOD_KEY = 'rdk.merchant.period';

const periodListeners = new Set<() => void>();
const readPeriod = (): Period => {
  const v = window.localStorage.getItem(PERIOD_KEY);
  return v === 'week' || v === 'month' ? v : 'today';
};
function usePeriod(): [Period, (p: Period) => void] {
  const period = useSyncExternalStore(
    (cb) => {
      periodListeners.add(cb);
      return () => periodListeners.delete(cb);
    },
    readPeriod,
    () => 'today' as Period,
  );
  return [
    period,
    (p) => {
      window.localStorage.setItem(PERIOD_KEY, p);
      periodListeners.forEach((l) => l());
    },
  ];
}

type Summary = {
  from: string;
  to: string;
  orders: { total: number; completed: number; lost: number; open: number };
  grossOre: number;
  netOre: number;
  averageOrderOre: number;
  series: { bucket: string; orders: number; completed: number; grossOre: number }[];
};
type ItemsReport = { items: { itemId: string; name: string; nameEn: string | null; qty: number; revenueOre: number; share: number }[] };
type Reviews = { items: { id: string; rating: number; comment: string | null; author: string; createdAt: string; reply: unknown }[] };

function useSummary(rid: string, from: string, to: string) {
  return useQuery({
    queryKey: ['merchant', rid, 'summary', from, to],
    queryFn: async () =>
      (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/reports/summary', { params: { path: { restaurantId: rid }, query: { from, to } } }))
        .data as unknown as Summary,
    staleTime: 60_000,
  });
}

/** Change vs the previous period, as StatCard's delta. */
function delta(now: number, before: number | undefined, locale: 'da' | 'en', goodWhenUp = true) {
  if (before === undefined || before === 0 || now === before) return undefined;
  const change = (now - before) / before;
  return { text: formatPercent(Math.abs(change), locale, 1), direction: change > 0 ? ('up' as const) : ('down' as const), positive: change > 0 === goodWhenUp };
}

/** M02 — today's (or the period's) figures, what needs attention, and recent activity. */
export function MerchantDashboard() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, restaurantName, company, role, can } = useMerchant();
  const [period, setPeriod] = usePeriod();
  const n = DAYS[period];
  const from = reportDay(-(n - 1));
  const to = reportDay(0);
  const summary = useSummary(rid, from, to);
  const previous = useSummary(rid, reportDay(-(2 * n - 1)), reportDay(-n));
  const items = useQuery({
    queryKey: ['merchant', rid, 'items', from, to],
    queryFn: async () =>
      (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/reports/items', { params: { path: { restaurantId: rid }, query: { from, to } } }))
        .data as unknown as ItemsReport,
    staleTime: 300_000,
  });
  const reviews = useQuery({
    queryKey: ['merchant', rid, 'reviews', 'latest'],
    enabled: can('review.read'),
    queryFn: async () =>
      (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/reviews', { params: { path: { restaurantId: rid }, query: { limit: 3 } } }))
        .data as unknown as Reviews,
    staleTime: 300_000,
  });
  const active = useActiveOrders(rid);
  const toReconcile = useShifts(rid, 'to_reconcile', '', can('cash.reconcile'));
  const restaurant = useMerchantRestaurant(rid);
  useRestaurantRoom(rid);

  const waiting = (active.data ?? []).filter((o) => o.status === 'placed');
  const paused = restaurant.data?.computedStatus.state === 'paused';
  const s = summary.data;
  const p = previous.data;
  const comparison = t(`merchant.dashboard.vs.${period}`);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('nav.dashboard')}
        description={[restaurantName, company, role && t(`role.${role}`)].filter(Boolean).join(' · ')}
        className="mb-0"
        actions={
          <label className="flex items-center gap-2 text-caption font-semibold text-ink-800">
            {t('merchant.history.period')}
            <NativeSelect value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
              {(['today', 'week', 'month'] as const).map((k) => (
                <option key={k} value={k}>
                  {t(`merchant.dashboard.period.${k}`)}
                </option>
              ))}
            </NativeSelect>
          </label>
        }
      />

      {waiting.length ? (
        <Alert
          tone="warning"
          title={t('merchant.dashboard.waiting', { count: waiting.length })}
          action={
            <Button asChild size="sm">
              <Link href={href(`/merchant/${rid}/orders`)}>{t('merchant.dashboard.toLive')}</Link>
            </Button>
          }
        >
          {waiting.map((o) => o.orderNumber).join(', ')}
        </Alert>
      ) : null}
      {paused ? (
        <Alert tone="warning" title={t('merchant.board.pausedTitle')}>
          {t('merchant.board.pausedBody')}
        </Alert>
      ) : null}
      {toReconcile.data?.length ? (
        <Alert
          tone="info"
          title={t('merchant.dashboard.toReconcile', { count: toReconcile.data.length })}
          action={
            <Button asChild size="sm" variant="outline">
              <Link href={href(`/merchant/${rid}/deliveries/cash`)}>{t('merchant.dashboard.toCash')}</Link>
            </Button>
          }
        />
      ) : null}
      {restaurant.data?.status === 'draft' ? (
        <Alert
          tone="info"
          title={t('merchant.dashboard.draftTitle')}
          action={
            can('restaurant.write') ? (
              <Button asChild size="sm">
                <Link href={href(`/merchant/onboarding/${rid}`)}>{t('merchant.dashboard.toGoLive')}</Link>
              </Button>
            ) : undefined
          }
        >
          {t('merchant.dashboard.draftBody')}
        </Alert>
      ) : null}

      {summary.isError ? (
        <ErrorState error={summary.error} onRetry={() => summary.refetch()} />
      ) : (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {s ? (
            <>
              <StatCard
                icon={<Receipt />}
                label={t('merchant.dashboard.kpi.orders')}
                value={formatNumber(s.orders.completed, locale)}
                delta={delta(s.orders.completed, p?.orders.completed, locale)}
                comparison={comparison}
              />
              <StatCard
                icon={<Wallet />}
                label={t('merchant.dashboard.kpi.revenue')}
                value={formatMoney(s.grossOre, locale)}
                delta={delta(s.grossOre, p?.grossOre, locale)}
                comparison={comparison}
              />
              <StatCard
                icon={<ShoppingBasket />}
                label={t('merchant.dashboard.kpi.average')}
                value={formatMoney(s.averageOrderOre, locale)}
                delta={delta(s.averageOrderOre, p?.averageOrderOre, locale)}
                comparison={comparison}
              />
              <StatCard
                icon={<Ban />}
                label={t('merchant.dashboard.kpi.lost')}
                value={formatNumber(s.orders.lost, locale)}
                delta={delta(s.orders.lost, p?.orders.lost, locale, false)}
                comparison={comparison}
              />
            </>
          ) : (
            [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-lg" />)
          )}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="revenue-title" className="rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
          <h2 id="revenue-title" className="text-h3 font-bold text-ink-900">
            {t('merchant.dashboard.revenue')}
          </h2>
          <p className="text-caption text-ink-600">{t('merchant.dashboard.revenueNote')}</p>
          {s ? <RevenueBars series={s.series} /> : <Skeleton className="mt-4 h-48" />}
        </section>

        <section aria-labelledby="top-title" className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
          <h2 id="top-title" className="text-h3 font-bold text-ink-900">
            {t('merchant.dashboard.topItems')}
          </h2>
          {items.isPending ? (
            <Skeleton className="h-32" />
          ) : !items.data?.items.length ? (
            <p className="text-body text-ink-600">{t('merchant.dashboard.noSales')}</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {items.data.items.slice(0, 5).map((item) => (
                <li key={item.itemId} className="flex flex-col gap-1">
                  <span className="flex justify-between gap-2 text-body">
                    <span className="font-semibold text-ink-900">{locale === 'en' && item.nameEn ? item.nameEn : item.name}</span>
                    <span className="tnum text-ink-800">{t('merchant.dashboard.sold', { count: item.qty })}</span>
                  </span>
                  <span aria-hidden className="h-2 rounded-full bg-surface-sunken">
                    <span className="block h-2 rounded-full bg-brand-600" style={{ width: `${Math.max(item.share * 100, 2)}%` }} />
                  </span>
                  <span className="tnum text-caption text-ink-600">
                    {formatMoney(item.revenueOre, locale)} · {formatPercent(item.share, locale)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="recent-title" className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
          <div className="flex items-center justify-between gap-3">
            <h2 id="recent-title" className="text-h3 font-bold text-ink-900">
              {t('merchant.dashboard.open')}
            </h2>
            <Link href={href(`/merchant/${rid}/orders/history`)} className="text-body font-semibold text-brand-800 underline-offset-4 hover:underline">
              {t('merchant.dashboard.allOrders')}
            </Link>
          </div>
          {active.isPending ? (
            <Skeleton className="h-24" />
          ) : !active.data?.length ? (
            <p className="text-body text-ink-600">{t('merchant.board.noneTitle')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border-subtle">
              {[...active.data]
                .reverse()
                .slice(0, 5)
                .map((o) => (
                  <li key={o.id}>
                    <Link href={href(`/merchant/${rid}/orders/${o.id}`)} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 hover:bg-surface-sunken">
                      <span className="tnum w-20 font-semibold text-ink-900">{o.orderNumber}</span>
                      <span className="tnum text-caption text-ink-600">{formatTime(o.releasedAt ?? o.createdAt, locale)}</span>
                      <span className="flex-1 text-body text-ink-800">{shortName(o.contact.name)}</span>
                      <FulfilmentTag fulfilment={o.fulfilment} />
                      <span className="tnum w-24 text-right font-semibold text-ink-900">{formatMoney(o.totalOre, locale)}</span>
                      <StatusChip domain="order" value={o.status} size="sm" />
                    </Link>
                  </li>
                ))}
            </ul>
          )}
        </section>

        {can('review.read') ? (
          <section aria-labelledby="reviews-title" className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
            <h2 id="reviews-title" className="text-h3 font-bold text-ink-900">
              {t('merchant.dashboard.reviews')}
            </h2>
            {reviews.isPending ? (
              <Skeleton className="h-24" />
            ) : !reviews.data?.items.length ? (
              <p className="text-body text-ink-600">{t('merchant.dashboard.noReviews')}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {reviews.data.items.map((r) => (
                  <li key={r.id} className="flex flex-col gap-1 text-body">
                    <span className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-ink-900">
                        <Star aria-hidden className="size-4 fill-current text-brand-600" />
                        <span className="sr-only">{t('merchant.dashboard.rating')}</span>
                        {r.rating}
                      </span>
                      <span className="text-caption text-ink-600">
                        {r.author} · {formatDate(r.createdAt, locale)}
                      </span>
                    </span>
                    {r.comment ? <span className="line-clamp-2 text-ink-800">{r.comment}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** One series (revenue per day): bars from the baseline, hover/focus tooltip, table for screen readers. */
export function RevenueBars({
  series,
  showTable = false,
}: {
  series: Pick<Summary['series'][number], 'bucket' | 'completed' | 'grossOre'>[];
  showTable?: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...series.map((b) => b.grossOre), 1);
  const label = (bucket: string) => formatDate(`${bucket}T12:00:00Z`, locale);
  const every = Math.ceil(series.length / 8); // at most ~8 axis labels

  return (
    <div className="mt-4">
      <div className="relative flex h-48 items-end gap-0.5 border-b border-border-strong" aria-hidden>
        {series.map((b, i) => (
          <div
            key={b.bucket}
            className="relative flex h-full flex-1 items-end justify-center"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover((h) => (h === i ? null : h))}
          >
            <div
              // A bar stays bar-shaped with few days (one day would otherwise fill the whole chart).
              className={cn('w-full max-w-14 rounded-t bg-brand-600 transition-opacity', hover !== null && hover !== i && 'opacity-60')}
              style={{ height: b.grossOre ? `${Math.max((b.grossOre / max) * 100, 2)}%` : 0 }}
            />
            {hover === i ? (
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 rounded-md bg-ink-900 px-3 py-2 text-caption whitespace-nowrap text-white shadow-e2">
                <span className="block font-semibold">{label(b.bucket)}</span>
                <span className="tnum block">{formatMoney(b.grossOre, locale)}</span>
                <span className="tnum block">{t('merchant.dashboard.ordersCount', { count: b.completed })}</span>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5" aria-hidden>
        {series.map((b, i) => (
          <span key={b.bucket} className="tnum flex-1 truncate text-center text-[0.75rem] text-ink-500">
            {i % every === 0 ? label(b.bucket) : ''}
          </span>
        ))}
      </div>
      {/* The hidden box is around the table: a table itself never gets narrower than its text. */}
      <div className={showTable ? 'mt-4' : 'sr-only'}>
        <table className="w-full text-left text-body [&_td]:tabular-nums [&_td]:py-1 [&_th]:py-1">
          <caption>{t('merchant.dashboard.revenue')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('merchant.dashboard.day')}</th>
              <th scope="col">{t('merchant.dashboard.kpi.revenue')}</th>
              <th scope="col">{t('merchant.dashboard.kpi.orders')}</th>
            </tr>
          </thead>
          <tbody>
            {series.map((b) => (
              <tr key={b.bucket}>
                <th scope="row">{label(b.bucket)}</th>
                <td>{formatMoney(b.grossOre, locale)}</td>
                <td>{b.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
