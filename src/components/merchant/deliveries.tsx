'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Bike, Phone, TriangleAlert, Users } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { isApiError } from '@/lib/api/errors';
import { cn } from '@/lib/cn';
import { formatMoney, formatPhone, formatTime } from '@/lib/format';
import {
  canReassign,
  DISPATCH_GROUPS,
  dispatchGroup,
  driverName,
  isAssignable,
  liveAssignment,
  shiftState,
  sortDrivers,
  useShifts,
  type DispatchGroup,
  type ShiftCash,
} from '@/lib/merchant/delivery';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import {
  refreshOrders,
  runOrderAction,
  useActiveOrders,
  useDrivers,
  useRestaurantRoom,
  type Driver,
  type MerchantOrder,
  type OrderAction,
} from '@/lib/merchant/orders';
import { presetRange, useReport, type DriversReport, type PeriodPreset } from '@/lib/merchant/reports';
import { translateDynamic } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { AssignSheet } from './order-actions';
import { FulfilmentTag, PaymentTag } from './order-ticket';

const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';

// ---- Sub-navigation ------------------------------------------------------------------------------

const DELIVERY_PAGES = [
  { slug: '', label: 'merchant.delivery.tabs.dispatch', permission: 'delivery.manage' },
  { slug: '/drivers', label: 'merchant.delivery.tabs.drivers', permission: 'delivery.manage' },
  { slug: '/cash', label: 'merchant.delivery.tabs.cash', permission: 'cash.reconcile' },
] as const;

/** Tabs between D08, D09 and D10, under the page header. */
export function DeliveryTabs() {
  const t = useT();
  const href = useHref();
  const pathname = usePathname();
  const { rid, can } = useMerchant();
  const root = `/merchant/${rid}/deliveries`;
  return (
    <nav aria-label={t('nav.deliveries')} className="-mx-1 overflow-x-auto border-b border-border-subtle [scrollbar-width:none]">
      <ul className="flex min-w-max gap-1 px-1">
        {DELIVERY_PAGES.filter((p) => can(p.permission)).map((p) => {
          const current = p.slug ? pathname.endsWith(`/deliveries${p.slug}`) : pathname.endsWith('/deliveries');
          return (
            <li key={p.slug}>
              <Link
                href={href(root + p.slug)}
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

/** Cash each driver holds right now: Σ expected cash of their open shift (D08/D09). */
function useCashHeld(rid: string, enabled: boolean) {
  const open = useShifts(rid, 'open', '', enabled);
  return useMemo(() => {
    const map = new Map<string, ShiftCash>();
    for (const s of open.data ?? []) map.set(s.driver.userId, s);
    return map;
  }, [open.data]);
}

// ---- D08 Dispatch ------------------------------------------------------------------------------

type Filter = 'all' | DispatchGroup;

/** `/merchant/[rid]/deliveries` (D08): assign, follow and resolve the restaurant's own deliveries. */
export function DispatchPage() {
  const t = useT();
  const href = useHref();
  const { rid, can } = useMerchant();
  useRestaurantRoom(rid);
  const orders = useActiveOrders(rid);
  const drivers = useDrivers(rid, true);
  const cash = useCashHeld(rid, can('cash.reconcile'));
  const [filter, setFilter] = useState<Filter>('all');

  const groups = useMemo(() => {
    const out: Record<DispatchGroup, MerchantOrder[]> = { unassigned: [], active: [], failed: [] };
    for (const o of orders.data ?? []) {
      const g = dispatchGroup(o);
      if (g) out[g].push(o);
    }
    // Earliest ready first, so the next one out is on top.
    const when = (o: MerchantOrder) => o.estimatedReadyAt ?? o.readyAt ?? o.createdAt;
    out.unassigned.sort((a, b) => when(a).localeCompare(when(b)));
    return out;
  }, [orders.data]);
  const waiting = (orders.data ?? []).filter((o) => o.fulfilment === 'delivery' && o.status === 'placed').length;
  const onShift = (drivers.data ?? []).filter((d) => d.onShift);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <PageHeader className="mb-0" title={t('nav.deliveries')} description={t('merchant.delivery.intro')} />
        <DeliveryTabs />
      </div>

      {drivers.data && drivers.data.length === 0 ? (
        <Alert
          tone="warning"
          title={t('merchant.delivery.noDriversTitle')}
          action={
            can('staff.read') ? (
              <Button asChild size="sm" variant="outline">
                <Link href={href(`/merchant/${rid}/staff`)}>{t('merchant.delivery.toStaff')}</Link>
              </Button>
            ) : null
          }
        >
          {t('merchant.delivery.noDriversBody')}
        </Alert>
      ) : drivers.data && onShift.length === 0 ? (
        <Alert tone="warning" title={t('merchant.delivery.nobodyOnShift')}>
          {t('merchant.delivery.nobodyOnShiftBody')}
        </Alert>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-4">
          <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
            <TabsList aria-label={t('merchant.delivery.filter')}>
              <TabsTrigger value="all">{t('merchant.delivery.groups.all')}</TabsTrigger>
              {DISPATCH_GROUPS.map((g) => (
                <TabsTrigger key={g} value={g}>
                  {t(`merchant.delivery.groups.${g}`)} ({groups[g].length})
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          {waiting > 0 ? (
            <p className="text-body text-ink-700">
              {t('merchant.delivery.waiting', { count: waiting })}{' '}
              <Link href={href(`/merchant/${rid}/orders`)} className="font-semibold text-brand-800 underline-offset-4 hover:underline">
                {t('nav.liveOrders')}
              </Link>
            </p>
          ) : null}
          {orders.isPending ? (
            <Skeleton className="h-64 rounded-lg" />
          ) : orders.isError ? (
            <ErrorState error={orders.error} onRetry={() => void orders.refetch()} className={card} />
          ) : (
            DISPATCH_GROUPS.filter((g) => filter === 'all' || filter === g).map((g) => (
              <section key={g} aria-labelledby={`group-${g}`} className="flex flex-col gap-3">
                <h2 id={`group-${g}`} className="text-h3 font-bold text-ink-900">
                  {t(`merchant.delivery.groups.${g}`)} <span className="tnum text-ink-600">({groups[g].length})</span>
                </h2>
                {groups[g].length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border-subtle px-4 py-6 text-center text-body text-ink-600">
                    {t(`merchant.delivery.empty.${g}`)}
                  </p>
                ) : (
                  <ul className="grid gap-3 lg:grid-cols-2">
                    {groups[g].map((o) => (
                      <li key={o.id}>
                        <DeliveryCard order={o} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))
          )}
        </div>
        <DriverPanel drivers={drivers.data} loading={drivers.isPending} orders={orders.data ?? []} cash={cash} />
      </div>
    </div>
  );
}

function DeliveryCard({ order: o }: { order: MerchantOrder }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'assign' | 'close' | null>(null);
  const live = liveAssignment(o);
  const a = o.address;
  const due = o.payment ? o.payment.amountDueOre - o.payment.amountPaidOre : 0;

  async function run(action: OrderAction, success: string) {
    setBusy(action.kind);
    try {
      await runOrderAction(rid, o, action);
      toast.success({ title: success });
      setDialog(null);
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err) });
      if (isApiError(err) && err.status === 409) setDialog(null);
    } finally {
      setBusy(null);
      refreshOrders(queryClient, rid);
    }
  }

  return (
    <article
      aria-labelledby={`delivery-${o.id}`}
      className={cn(card, 'flex h-full flex-col gap-3 p-4', o.status === 'delivery_failed' && 'border-warning-ink/40')}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={`delivery-${o.id}`} className="tnum text-h3 font-bold text-ink-900">
            <Link
              href={href(`/merchant/${rid}/orders/${o.id}`)}
              className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
            >
              {o.orderNumber}
            </Link>
          </h3>
          <FulfilmentTag fulfilment={o.fulfilment} />
        </div>
        <div className="flex flex-wrap justify-end gap-1">
          <StatusChip domain="order" value={o.status} size="sm" />
          {live ? <StatusChip domain="assignment" value={live.status} size="sm" /> : null}
        </div>
      </header>

      <dl className="flex flex-col gap-1 text-body">
        <dt className="sr-only">{t('merchant.delivery.time')}</dt>
        <dd className="tnum text-caption font-semibold text-ink-800">
          {o.status === 'ready'
            ? t('merchant.delivery.readySince', { time: formatTime(o.readyAt ?? o.createdAt, locale) })
            : o.estimatedReadyAt && isAssignable(o)
              ? t('merchant.board.readyAt', { time: formatTime(o.estimatedReadyAt, locale) })
              : o.estimatedDeliveryAt
                ? t('merchant.delivery.eta', { time: formatTime(o.estimatedDeliveryAt, locale) })
                : null}
        </dd>
        {a ? (
          <>
            <dt className="sr-only">{t('merchant.delivery.address')}</dt>
            <dd className="text-ink-900">
              {a.street} {a.houseNo}
              {a.floor || a.door ? `, ${[a.floor ? `${a.floor}.` : null, a.door].filter(Boolean).join(' ')}` : ''} · {a.postcode} {a.city}
            </dd>
          </>
        ) : null}
        <dt className="sr-only">{t('merchant.delivery.payment')}</dt>
        <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="tnum font-semibold text-ink-900">
            {due > 0 ? t('merchant.delivery.collect', { amount: formatMoney(due, locale) }) : formatMoney(o.totalOre, locale)}
          </span>
          <PaymentTag payment={o.payment} />
        </dd>
        {live ? (
          <>
            <dt className="sr-only">{t('merchant.board.driver')}</dt>
            <dd className="text-ink-800">
              {t('merchant.board.driver')} <span className="font-semibold text-ink-900">{live.driver.name ?? t('merchant.assign.unnamed')}</span>
            </dd>
          </>
        ) : null}
      </dl>

      {o.status === 'delivery_failed' && o.delivery ? (
        <p className="rounded-md bg-warning-tint px-3 py-2 text-caption text-warning-ink">
          <TriangleAlert aria-hidden className="mr-1 inline size-4 align-text-bottom" />
          {t('merchant.delivery.failedBy', {
            name: o.delivery.driver.name ?? t('merchant.assign.unnamed'),
            reason: o.delivery.failReason ? translateDynamic(t, `merchant.failReason.${o.delivery.failReason}`, o.delivery.failReason) : '—',
          })}
        </p>
      ) : null}

      <div className="mt-auto flex flex-wrap gap-2">
        {o.status === 'delivery_failed' ? (
          can('delivery.resolve') ? (
            <>
              <Button size="sm" loading={busy === 'retry'} onClick={() => void run({ kind: 'retry' }, t('merchant.actions.retried'))}>
                {t('merchant.actions.retry')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDialog('close')}>
                {t('merchant.actions.closeFailed')}
              </Button>
            </>
          ) : (
            <p className="text-caption text-ink-600">{t('merchant.delivery.managerResolves')}</p>
          )
        ) : can('delivery.manage') && isAssignable(o) && (!live || canReassign(o)) ? (
          <>
            <Button size="sm" variant={live ? 'outline' : 'primary'} onClick={() => setDialog('assign')}>
              <Bike aria-hidden className="size-4" />
              {live ? t('merchant.actions.changeDriver') : t('merchant.actions.assign')}
            </Button>
            {live ? (
              <Button size="sm" variant="ghost" loading={busy === 'unassign'} onClick={() => void run({ kind: 'unassign' }, t('merchant.actions.unassigned'))}>
                {t('merchant.actions.unassign')}
              </Button>
            ) : null}
          </>
        ) : live ? (
          <p className="text-caption text-ink-600">{t('merchant.delivery.left')}</p>
        ) : null}
      </div>

      <Sheet open={dialog === 'assign'} onOpenChange={(open) => !open && setDialog(null)}>
        {dialog === 'assign' ? (
          <AssignSheet
            rid={rid}
            current={live?.driver.userId ?? null}
            busy={busy === 'assign'}
            onPick={(driverUserId, name) => void run({ kind: 'assign', driverUserId }, t('merchant.assign.done', { name, number: o.orderNumber }))}
          />
        ) : null}
      </Sheet>
      <Dialog open={dialog === 'close'} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent
          size="sm"
          title={t('merchant.delivery.closeTitle', { number: o.orderNumber })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy === 'close'} onClick={() => void run({ kind: 'close' }, t('merchant.actions.closed'))}>
                {t('merchant.actions.closeFailed')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.delivery.closeBody')}</p>
        </DialogContent>
      </Dialog>
    </article>
  );
}

function DriverPanel({
  drivers,
  loading,
  orders,
  cash,
}: {
  drivers: Driver[] | undefined;
  loading: boolean;
  orders: MerchantOrder[];
  cash: Map<string, ShiftCash>;
}) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const on = sortDrivers((drivers ?? []).filter((d) => d.onShift));
  const off = (drivers ?? []).filter((d) => !d.onShift);
  const tasksOf = (id: string) => orders.filter((o) => liveAssignment(o)?.driver.userId === id);
  return (
    <aside aria-labelledby="drivers-on-shift" className={cn(card, 'flex flex-col gap-4 xl:sticky xl:top-20')}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="drivers-on-shift" className="text-h3 font-bold text-ink-900">
          {t('merchant.delivery.onShiftTitle', { count: on.length })}
        </h2>
        <Link href={href(`/merchant/${rid}/deliveries/drivers`)} className="text-body font-semibold text-brand-800 underline-offset-4 hover:underline">
          {t('merchant.delivery.seeAll')}
        </Link>
      </div>
      {loading ? (
        <Skeleton className="h-24" />
      ) : on.length === 0 ? (
        <p className="text-body text-ink-600">{t('merchant.delivery.nobodyOnShift')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {on.map((d) => {
            const tasks = tasksOf(d.userId);
            const held = cash.get(d.userId);
            const name = driverName(d) || t('merchant.assign.unnamed');
            return (
              <li key={d.userId} className="flex items-start gap-3">
                <Avatar name={name} size="sm" />
                <div className="min-w-0 flex-1 text-body">
                  <p className="flex flex-wrap items-center gap-x-2 font-semibold text-ink-900">
                    {name}
                    <Badge tone="success" size="sm">
                      {t('merchant.assign.onShift')}
                    </Badge>
                  </p>
                  <p className="text-caption text-ink-700">
                    {t('merchant.delivery.activeCount', { count: d.activeTasks })}
                    {tasks.length ? `: ${tasks.map((o) => o.orderNumber).join(', ')}` : ''}
                  </p>
                  {can('cash.reconcile') && held ? (
                    <p className="tnum text-caption text-ink-700">{t('merchant.delivery.cashHeld', { amount: formatMoney(held.cash.expectedOre, locale) })}</p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {off.length ? (
        <p className="border-t border-border-subtle pt-3 text-caption text-ink-600">
          {t('merchant.delivery.offShiftList', { names: off.map((d) => driverName(d) || t('merchant.assign.unnamed')).join(', ') })}
        </p>
      ) : null}
      <p className="text-caption text-ink-600">{t('merchant.delivery.noLiveMap')}</p>
    </aside>
  );
}

// ---- D09 Drivers -------------------------------------------------------------------------------

const DRIVER_PERIODS: PeriodPreset[] = ['today', 'yesterday', 'last7', 'last30'];

/** `/merchant/[rid]/deliveries/drivers` (D09): roster, shift state, load, cash and performance. */
export function DriversPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  useRestaurantRoom(rid);
  const drivers = useDrivers(rid, true);
  const orders = useActiveOrders(rid);
  const showCash = can('cash.reconcile');
  const showPerf = can('report.read');
  const cash = useCashHeld(rid, showCash);
  const [period, setPeriod] = useState<PeriodPreset>('today');
  const range = presetRange(period);
  const report = useReport<DriversReport>('drivers', rid, range, showPerf);
  const [openId, setOpenId] = useState<string | null>(null);
  const perf = new Map((report.data?.drivers ?? []).map((d) => [d.driverUserId, d]));
  const list = sortDrivers(drivers.data ?? []);
  const selected = list.find((d) => d.userId === openId) ?? null;
  const min = (v: number | null | undefined) => (v === null || v === undefined ? '—' : t('merchant.reports.minutes', { minutes: Math.round(v) }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <PageHeader
          className="mb-0"
          title={t('nav.deliveries')}
          description={t('merchant.delivery.driversIntro')}
          actions={
            can('staff.write') ? (
              <Button asChild variant="outline">
                <Link href={href(`/merchant/${rid}/staff`)}>
                  <Users aria-hidden className="size-4" />
                  {t('merchant.delivery.inviteDriver')}
                </Link>
              </Button>
            ) : null
          }
        />
        <DeliveryTabs />
      </div>
      {showPerf ? (
        <Field label={t('merchant.reports.period')} className="w-56">
          <NativeSelect value={period} onChange={(e) => setPeriod(e.target.value as PeriodPreset)}>
            {DRIVER_PERIODS.map((p) => (
              <option key={p} value={p}>
                {t(`merchant.reports.periods.${p}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : null}

      {drivers.isPending ? (
        <Skeleton className="h-64 rounded-lg" />
      ) : drivers.isError ? (
        <ErrorState error={drivers.error} onRetry={() => void drivers.refetch()} className={card} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Bike />}
          title={t('merchant.delivery.noDriversTitle')}
          body={t('merchant.delivery.noDriversBody')}
          className={card}
          action={
            can('staff.read') ? (
              <Button asChild variant="outline">
                <Link href={href(`/merchant/${rid}/staff`)}>{t('merchant.delivery.toStaff')}</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <section aria-labelledby="drivers-table" className={card}>
          <h2 id="drivers-table" className="sr-only">
            {t('merchant.delivery.tabs.drivers')}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-body">
              <thead className="text-caption text-ink-600">
                <tr className="border-b border-border-subtle">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {t('merchant.reports.driver')}
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {t('merchant.delivery.status')}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    {t('merchant.delivery.active')}
                  </th>
                  {showCash ? (
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {t('merchant.delivery.cashHeldCol')}
                    </th>
                  ) : null}
                  {showPerf ? (
                    <>
                      <th scope="col" className="py-2 pr-4 text-right font-semibold">
                        {t('merchant.reports.delivered')}
                      </th>
                      <th scope="col" className="py-2 pr-4 text-right font-semibold">
                        {t('merchant.reports.assignToDoor')}
                      </th>
                      <th scope="col" className="py-2 text-right font-semibold">
                        {t('merchant.reports.failed')}
                      </th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {list.map((d) => {
                  const name = driverName(d) || t('merchant.assign.unnamed');
                  const p = perf.get(d.userId);
                  const held = cash.get(d.userId);
                  return (
                    <tr key={d.userId}>
                      <th scope="row" className="py-2 pr-4 font-medium">
                        <button
                          type="button"
                          onClick={() => setOpenId(d.userId)}
                          className="inline-flex min-h-11 items-center gap-2 text-left font-semibold text-ink-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
                        >
                          <Avatar name={name} size="sm" />
                          {name}
                        </button>
                      </th>
                      <td className="py-2 pr-4">
                        <ShiftDot driver={d} />
                      </td>
                      <td className="tnum py-2 pr-4 text-right">{d.activeTasks}</td>
                      {showCash ? <td className="tnum py-2 pr-4 text-right">{held ? formatMoney(held.cash.expectedOre, locale) : '—'}</td> : null}
                      {showPerf ? (
                        <>
                          <td className="tnum py-2 pr-4 text-right">{report.isPending ? '…' : (p?.delivered ?? 0)}</td>
                          <td className="tnum py-2 pr-4 text-right">{report.isPending ? '…' : min(p?.averageAssignToDoorMinutes)}</td>
                          <td className="tnum py-2 text-right">{report.isPending ? '…' : (p?.failed ?? 0)}</td>
                        </>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {showPerf && report.data ? (
            <p className="mt-3 text-caption text-ink-600">{t('merchant.delivery.perfNote', { period: t(`merchant.reports.periods.${period}`) })}</p>
          ) : null}
        </section>
      )}

      <Sheet open={!!selected} onOpenChange={(open) => !open && setOpenId(null)}>
        {selected ? <DriverSheet driver={selected} orders={orders.data ?? []} held={cash.get(selected.userId) ?? null} /> : null}
      </Sheet>
    </div>
  );
}

function ShiftDot({ driver: d }: { driver: Driver }) {
  const t = useT();
  const locale = useLocale();
  return d.onShift ? (
    <span className="inline-flex items-center gap-2 text-ink-900">
      <span aria-hidden className="size-2.5 rounded-full bg-success-ink" />
      {d.shiftStartedAt ? t('merchant.delivery.onShiftSince', { time: formatTime(d.shiftStartedAt, locale) }) : t('merchant.assign.onShift')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-2 text-ink-600">
      <span aria-hidden className="size-2.5 rounded-full border-2 border-ink-500" />
      {t('merchant.assign.offShift')}
    </span>
  );
}

function DriverSheet({ driver: d, orders, held }: { driver: Driver; orders: MerchantOrder[]; held: ShiftCash | null }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const name = driverName(d) || t('merchant.assign.unnamed');
  const tasks = orders.filter((o) => liveAssignment(o)?.driver.userId === d.userId);
  return (
    <SheetContent title={name}>
      <div className="flex flex-col gap-5">
        <ShiftDot driver={d} />
        {d.phone ? (
          <Button asChild variant="outline" className="self-start">
            <a href={`tel:${d.phone}`}>
              <Phone aria-hidden className="size-4" />
              {t('merchant.delivery.call', { phone: formatPhone(d.phone) })}
            </a>
          </Button>
        ) : (
          <p className="text-caption text-ink-600">{t('merchant.delivery.noPhone')}</p>
        )}
        <section aria-labelledby="driver-tasks" className="flex flex-col gap-2">
          <h3 id="driver-tasks" className="font-bold text-ink-900">
            {t('merchant.delivery.tasksNow')}
          </h3>
          {tasks.length === 0 ? (
            <p className="text-body text-ink-600">{t('merchant.delivery.noTasks')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {tasks.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2 rounded-md border border-border-subtle px-3 py-2">
                  <Link href={href(`/merchant/${rid}/orders/${o.id}`)} className="tnum font-semibold text-brand-800 underline-offset-4 hover:underline">
                    {o.orderNumber}
                  </Link>
                  {o.delivery ? <StatusChip domain="assignment" value={o.delivery.status} size="sm" /> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
        {can('cash.reconcile') && held ? (
          <section aria-labelledby="driver-cash" className="flex flex-col gap-2">
            <h3 id="driver-cash" className="font-bold text-ink-900">
              {t('merchant.delivery.cashHeldCol')}
            </h3>
            <p className="tnum text-body-lg font-bold text-ink-900">{formatMoney(held.cash.expectedOre, locale)}</p>
            <p className="text-caption text-ink-600">
              {t('merchant.cash.collections', { count: held.collections })} · {t(`status.shift.${shiftState(held)}`)}
            </p>
            <Link
              href={href(`/merchant/${rid}/deliveries/cash?shift=${held.id}`)}
              className="text-body font-semibold text-brand-800 underline-offset-4 hover:underline"
            >
              {t('merchant.delivery.toCash')}
            </Link>
          </section>
        ) : null}
      </div>
    </SheetContent>
  );
}
