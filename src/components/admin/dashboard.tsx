'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { AlertTriangle, BellRing, ClipboardList, MessageSquareWarning, ServerCrash, Store, Timer, TrendingUp } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { StatCard } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMoney, formatNumber, formatPercent, formatRelative, formatTime } from '@/lib/format';
import { useAdmin, useAdminSearch, useMetrics, type Metrics } from '@/lib/admin/admin';
import { useDebounced } from '@/lib/use-debounced';
import { useHref, useLocale, useT } from '@/i18n/client';
import { card, SearchBox } from './common';

/** Outbox alert thresholds (F30 A): oldest pending event over 60 s, or any dead event. */
const OUTBOX_LAG_S = 60;

/** `/admin` (AD01, super widgets SA01): today's numbers, refreshed every 30 s. */
export function DashboardPage() {
  const t = useT();
  const locale = useLocale();
  const { can, isSuper } = useAdmin();
  const metrics = useMetrics();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={t('nav.admin.dashboard')}
        description={metrics.data ? t('admin.dashboard.updated', { time: formatTime(metrics.data.generatedAt, locale) }) : undefined}
      />
      <QuickSearch />
      {metrics.isPending ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : metrics.isError ? (
        <ErrorState error={metrics.error} onRetry={() => void metrics.refetch()} className={card} />
      ) : (
        <>
          <Alerts m={metrics.data} />
          <section aria-labelledby="today" className="flex flex-col gap-3">
            <h2 id="today" className="text-h3 font-bold text-ink-900">
              {t('admin.dashboard.today')}
            </h2>
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <StatCard label={t('admin.dashboard.orders')} value={formatNumber(metrics.data.ordersToday, locale)} icon={<ClipboardList />} />
              <StatCard label={t('admin.dashboard.completed')} value={formatNumber(metrics.data.completedToday, locale)} icon={<TrendingUp />} />
              <StatCard label={t('admin.dashboard.gmv')} value={formatMoney(metrics.data.gmvTodayOre, locale)} />
              <StatCard
                label={t('admin.dashboard.rejectionRate')}
                value={metrics.data.rejectionRate === null ? '—' : formatPercent(metrics.data.rejectionRate, locale, 1)}
                comparison={t('admin.dashboard.rejectedExpired', { rejected: metrics.data.rejectedToday, expired: metrics.data.expiredToday })}
              />
              <StatCard
                label={t('admin.dashboard.acceptTime')}
                value={metrics.data.averageAcceptanceSeconds === null ? '—' : t('admin.dashboard.seconds', { n: metrics.data.averageAcceptanceSeconds })}
                icon={<Timer />}
              />
              <StatCard label={t('admin.dashboard.failedDeliveries')} value={formatNumber(metrics.data.failedDeliveriesToday, locale)} />
              <StatCard
                label={t('admin.dashboard.restaurants')}
                value={formatNumber(metrics.data.liveRestaurants, locale)}
                comparison={t('admin.dashboard.paused', { n: metrics.data.pausedRestaurants })}
                icon={<Store />}
              />
              <StatCard label={t('admin.dashboard.waiting')} value={formatNumber(metrics.data.unacceptedNow, locale)} icon={<BellRing />} />
            </div>
          </section>

          <section aria-labelledby="queues" className="flex flex-col gap-3">
            <h2 id="queues" className="text-h3 font-bold text-ink-900">
              {t('admin.dashboard.queues')}
            </h2>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {can('admin.merchant.review') ? (
                <Queue href="/admin/applications" icon={<ClipboardList />} label={t('nav.admin.applications')} count={metrics.data.pendingApplications} />
              ) : null}
              {can('admin.complaint.manage') ? (
                <Queue
                  href="/admin/complaints"
                  icon={<MessageSquareWarning />}
                  label={t('admin.dashboard.openComplaints')}
                  count={metrics.data.openComplaints}
                />
              ) : null}
              {isSuper ? <OutboxCard m={metrics.data} /> : null}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Alerts({ m }: { m: Metrics }) {
  const t = useT();
  const locale = useLocale();
  const { isSuper } = useAdmin();
  const items: ReactNode[] = [];
  if (m.escalatedNow > 0)
    items.push(
      <Alert key="esc" tone="danger" title={t('admin.dashboard.escalated', { n: m.escalatedNow })}>
        {m.oldestUnacceptedAt ? t('admin.dashboard.oldestWaiting', { ago: formatRelative(m.oldestUnacceptedAt, locale) }) : null}
      </Alert>,
    );
  if (isSuper && (m.outbox.deadCount > 0 || m.outbox.oldestPendingAgeS > OUTBOX_LAG_S))
    items.push(
      <Alert key="outbox" tone="warning" title={t('admin.dashboard.outboxAlert')}>
        {t('admin.dashboard.outboxBody', { dead: m.outbox.deadCount, age: m.outbox.oldestPendingAgeS })}
      </Alert>,
    );
  return items.length ? <div className="flex flex-col gap-3">{items}</div> : null;
}

function Queue({ href: to, icon, label, count }: { href: string; icon: ReactNode; label: string; count: number }) {
  const href = useHref();
  const t = useT();
  return (
    <Link
      href={href(to)}
      className={cn(card, 'flex items-center justify-between gap-3 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600')}
    >
      <span className="flex items-center gap-3 font-semibold text-ink-900 [&_svg]:size-5 [&_svg]:text-ink-600">
        {icon}
        {label}
      </span>
      <span className="tnum text-h2 font-bold text-ink-900">
        <span aria-hidden>{count}</span>
        <span className="sr-only">{t('admin.dashboard.count', { n: count })}</span>
      </span>
    </Link>
  );
}

function OutboxCard({ m }: { m: Metrics }) {
  const t = useT();
  const href = useHref();
  const bad = m.outbox.deadCount > 0 || m.outbox.oldestPendingAgeS > OUTBOX_LAG_S;
  return (
    <Link
      href={href('/admin/system')}
      className={cn(card, 'flex flex-col gap-2 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600')}
    >
      <span className="flex items-center gap-3 font-semibold text-ink-900">
        {bad ? <AlertTriangle aria-hidden className="size-5 text-warning-ink" /> : <ServerCrash aria-hidden className="size-5 text-ink-600" />}
        {t('admin.dashboard.outbox')}
      </span>
      <span className="text-caption text-ink-700">
        {t('admin.dashboard.outboxStats', { dead: m.outbox.deadCount, age: m.outbox.oldestPendingAgeS, failures: m.outbox.publishFailures1m })}
      </span>
    </Link>
  );
}

function QuickSearch() {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim().length >= 2) router.push(href(`/admin/search?q=${encodeURIComponent(q.trim())}`));
      }}
    >
      <SearchBox value={q} onChange={setQ} label={t('admin.search.placeholder')} />
    </form>
  );
}

// ---- AD02 global search ------------------------------------------------------------------------

/** `/admin/search?q=` (AD02): orders, customers and restaurants; sections follow the admin's permissions. */
export function SearchPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const debounced = useDebounced(q, 300);
  const result = useAdminSearch(debounced);

  function change(v: string) {
    setQ(v);
    router.replace(href(`/admin/search${v.trim() ? `?q=${encodeURIComponent(v.trim())}` : ''}`), { scroll: false });
  }

  const data = result.data;
  const none = data && !data.orders?.length && !data.customers?.length && !data.restaurants?.length;
  type OrderHit = {
    checkoutId: string;
    orderId: string;
    orderNumber: string;
    status: string;
    totalOre: number;
    createdAt: string;
    restaurant: { name: string };
    contactName: string;
  };
  type CustomerHit = { id: string; name: string | null; email: string | null; phone: string | null; status: string; orders: number };
  type RestaurantHit = { id: string; name: string; status: string; city: string | null; merchant: { legalName: string; cvr: string } };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('nav.admin.search')} description={t('admin.search.intro')} />
      <SearchBox value={q} onChange={change} label={t('admin.search.placeholder')} />
      {debounced.trim().length < 2 ? (
        <p className="text-body text-ink-600">{t('admin.search.hint')}</p>
      ) : result.isPending ? (
        <Skeleton className="h-64 rounded-lg" />
      ) : result.isError ? (
        <ErrorState error={result.error} onRetry={() => void result.refetch()} className={card} />
      ) : none ? (
        <EmptyState title={t('admin.search.none', { q: debounced })} body={t('admin.search.noneBody')} className={card} />
      ) : (
        <div className="flex flex-col gap-6">
          {data?.orders?.length ? (
            <Hits title={t('admin.search.orders')}>
              {(data.orders as OrderHit[]).map((o) => (
                <li key={o.orderId}>
                  <Link
                    href={href(`/admin/orders/${o.checkoutId}`)}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface-sunken"
                  >
                    <span className="flex flex-col">
                      <span className="tnum font-semibold text-brand-800">{o.orderNumber}</span>
                      <span className="text-caption text-ink-600">
                        {o.restaurant.name} · {o.contactName} · {formatDateTime(o.createdAt, locale)}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="tnum font-semibold">{formatMoney(o.totalOre, locale)}</span>
                      <StatusChip domain="order" value={o.status} size="sm" />
                    </span>
                  </Link>
                </li>
              ))}
            </Hits>
          ) : null}
          {data?.customers?.length ? (
            <Hits title={t('admin.search.customers')}>
              {(data.customers as CustomerHit[]).map((c) => (
                <li key={c.id}>
                  <Link href={href(`/admin/customers/${c.id}`)} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface-sunken">
                    <span className="flex flex-col">
                      <span className="font-semibold text-brand-800">{c.name ?? c.email ?? c.phone}</span>
                      <span className="text-caption text-ink-600">{[c.email, c.phone].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-caption text-ink-700">{t('admin.customers.orderCount', { n: c.orders })}</span>
                      <StatusChip domain="account" value={c.status} size="sm" />
                    </span>
                  </Link>
                </li>
              ))}
            </Hits>
          ) : null}
          {data?.restaurants?.length ? (
            <Hits title={t('admin.search.restaurants')}>
              {(data.restaurants as RestaurantHit[]).map((r) => (
                <li key={r.id}>
                  <Link
                    href={href(`/admin/restaurants/${r.id}`)}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface-sunken"
                  >
                    <span className="flex flex-col">
                      <span className="font-semibold text-brand-800">{r.name}</span>
                      <span className="text-caption text-ink-600">
                        {r.merchant.legalName} · CVR {r.merchant.cvr}
                        {r.city ? ` · ${r.city}` : ''}
                      </span>
                    </span>
                    <StatusChip domain="restaurant" value={r.status} size="sm" />
                  </Link>
                </li>
              ))}
            </Hits>
          ) : null}
        </div>
      )}
    </div>
  );
}

function Hits({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-h3 font-bold text-ink-900">{title}</h2>
      <ul className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-border-subtle bg-surface shadow-e1">{children}</ul>
    </section>
  );
}
