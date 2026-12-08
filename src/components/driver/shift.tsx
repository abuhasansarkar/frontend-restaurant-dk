'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Clock, History, Play, Square } from 'lucide-react';
import { PushToggle } from '@/components/shell/push-toggle';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, useOnline } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';
import { formatDate, formatMoney, formatTime } from '@/lib/format';
import { staffRestaurants, useSession } from '@/lib/auth/session';
import {
  addressOf,
  collected,
  endShift,
  refreshDriver,
  shiftTotals,
  startShift,
  useActiveTasks,
  useCurrentShifts,
  useHistory,
  type Shift,
  type Task,
} from '@/lib/driver/tasks';
import { driverErrorMessage } from '@/lib/driver/errors';
import { useHref, useLocale, useT } from '@/i18n/client';

const card = 'rounded-lg border border-border-subtle bg-surface p-4 shadow-e1';

// ---- D02 Shift ---------------------------------------------------------------------------------

/** `/delivery/shift` (D02): start a shift per restaurant, see its totals, end it. */
export function ShiftPage() {
  const t = useT();
  const session = useSession();
  const shifts = useCurrentShifts();
  const active = useActiveTasks();
  const restaurants = session.data ? staffRestaurants(session.data).filter((r) => r.roles.includes('driver')) : [];

  if (shifts.isPending || session.isPending) return <Skeleton className="h-64 rounded-lg" />;
  if (shifts.isError) return <ErrorState error={shifts.error} onRetry={() => void shifts.refetch()} className={card} />;

  const open = shifts.data;
  // Restaurants with tasks waiting come first, so the default choice is the one that needs you.
  const waiting = (rid: string) => (active.data ?? []).some((x) => x.restaurant.id === rid);
  const free = restaurants.filter((r) => !open.some((s) => s.restaurantId === r.id)).sort((a, b) => Number(waiting(b.id)) - Number(waiting(a.id)));
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h2 font-bold text-ink-900">{t('driver.shift.title')}</h1>
      {open.map((s) => (
        <OpenShift key={s.id} shift={s} name={restaurants.find((r) => r.id === s.restaurantId)?.name ?? '—'} />
      ))}
      {free.length > 0 ? <StartShift restaurants={free} first={open.length === 0} /> : null}
      {restaurants.length === 0 ? <Alert tone="warning" title={t('driver.shift.noRestaurant')} /> : null}
      <section aria-label={t('push.label')} className={cn(card, 'flex flex-col gap-2')}>
        <PushToggle description="push.driverBody" />
      </section>
    </div>
  );
}

function StartShift({ restaurants, first }: { restaurants: { id: string; name: string }[]; first: boolean }) {
  const t = useT();
  const online = useOnline();
  const queryClient = useQueryClient();
  // No choice until the driver picks: the default follows the sorted list as tasks load.
  const [rid, setRid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = rid && restaurants.some((r) => r.id === rid) ? rid : restaurants[0]!.id;

  async function start() {
    setBusy(true);
    try {
      await startShift(chosen);
      toast.success({ title: t('driver.shift.started') });
      refreshDriver(queryClient);
    } catch (e) {
      toast.error({ title: driverErrorMessage(t, e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="start-shift" className={cn(card, 'flex flex-col gap-4')}>
      <div className="flex items-center gap-3">
        <Clock aria-hidden className="size-6 text-ink-600" />
        <div>
          <h2 id="start-shift" className="text-h3 font-bold text-ink-900">
            {first ? t('driver.offShift') : t('driver.shift.another')}
          </h2>
          <p className="text-body text-ink-700">{t('driver.shift.startBody')}</p>
        </div>
      </div>
      {restaurants.length > 1 ? (
        <Field label={t('driver.shift.restaurant')}>
          <NativeSelect value={chosen} onChange={(e) => setRid(e.target.value)}>
            {restaurants.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : (
        <p className="font-semibold text-ink-900">{restaurants[0]!.name}</p>
      )}
      <Button size="lg" className="h-14" loading={busy} disabled={!online} onClick={() => void start()}>
        <Play aria-hidden className="size-5" />
        {t('driver.shift.start')}
      </Button>
    </section>
  );
}

function OpenShift({ shift, name }: { shift: Shift; name: string }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const online = useOnline();
  const queryClient = useQueryClient();
  const active = useActiveTasks();
  const history = useHistory();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const finished = history.data?.pages.flatMap((p) => p.items) ?? [];
  const totals = shiftTotals(finished, shift.startedAt, shift.restaurantId);
  const remaining = (active.data ?? []).filter((x) => x.restaurant.id === shift.restaurantId && x.status !== 'failed').length;

  async function end() {
    setBusy(true);
    try {
      await endShift(shift.id);
      toast.success({ title: t('driver.shift.ended') });
      setConfirm(false);
      refreshDriver(queryClient);
    } catch (e) {
      toast.error({ title: driverErrorMessage(t, e) });
      refreshDriver(queryClient);
    } finally {
      setBusy(false);
    }
  }

  const stats: [string, string][] = [
    [t('driver.shift.delivered'), String(totals.delivered)],
    [t('driver.shift.cash'), formatMoney(totals.cash, locale)],
    [t('driver.shift.terminal'), formatMoney(totals.terminal, locale)],
    [t('driver.shift.failed'), String(totals.failed)],
  ];

  return (
    <section aria-labelledby={`shift-${shift.id}`} className={cn(card, 'flex flex-col gap-4')}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id={`shift-${shift.id}`} className="text-h3 font-bold text-ink-900">
            {t('driver.onShift')}
          </h2>
          <p className="text-body text-ink-700">
            {name} · {t('driver.shift.since', { time: formatTime(shift.startedAt, locale) })}
          </p>
        </div>
        <StatusChip domain="shift" value="open" size="sm" />
      </div>
      <dl className="grid grid-cols-2 gap-3">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-md bg-surface-sunken p-3">
            <dt className="text-caption text-ink-600">{label}</dt>
            <dd className="tnum text-h3 font-bold text-ink-900">{value}</dd>
          </div>
        ))}
      </dl>
      {totals.mixed > 0 ? <p className="text-caption text-ink-600">{t('driver.shift.mixed', { count: totals.mixed })}</p> : null}
      {remaining > 0 ? (
        <Alert
          tone="warning"
          title={t('driver.shift.activeLeft', { count: remaining })}
          action={
            <Button asChild size="sm" variant="outline">
              <Link href={href('/delivery')}>{t('nav.driver.tasks')}</Link>
            </Button>
          }
        />
      ) : null}
      <Button size="lg" variant="outline" className="h-14" disabled={!online || remaining > 0} onClick={() => setConfirm(true)}>
        <Square aria-hidden className="size-5" />
        {t('driver.shift.end')}
      </Button>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent
          size="sm"
          title={t('driver.shift.endTitle')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button loading={busy} onClick={() => void end()}>
                {t('driver.shift.end')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">
            {totals.cash > 0 ? t('driver.shift.handIn', { amount: formatMoney(totals.cash, locale) }) : t('driver.shift.noCash')}
          </p>
        </DialogContent>
      </Dialog>
    </section>
  );
}

// ---- D07 History -------------------------------------------------------------------------------

/** `/delivery/history` (D07): finished deliveries, grouped by day. */
export function HistoryPage() {
  const t = useT();
  const locale = useLocale();
  const history = useHistory();

  if (history.isPending) return <Skeleton className="h-64 rounded-lg" />;
  if (history.isError) return <ErrorState error={history.error} onRetry={() => void history.refetch()} className={card} />;

  const items = history.data.pages.flatMap((p) => p.items);
  const days = new Map<string, Task[]>();
  for (const task of items) {
    const day = formatDate(finishedAt(task), locale);
    days.set(day, [...(days.get(day) ?? []), task]);
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h2 font-bold text-ink-900">{t('driver.history.title')}</h1>
      {items.length === 0 ? (
        <EmptyState icon={<History />} title={t('driver.history.emptyTitle')} body={t('driver.history.emptyBody')} className={card} />
      ) : (
        [...days].map(([day, tasks]) => <Day key={day} day={day} tasks={tasks} />)
      )}
      {history.hasNextPage ? (
        <Button variant="outline" className="self-center" loading={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
          {t('driver.history.more')}
        </Button>
      ) : null}
    </div>
  );
}

const finishedAt = (t: Task) => t.deliveredAt ?? t.failedAt ?? t.unassignedAt ?? t.assignedAt;

function Day({ day, tasks }: { day: string; tasks: Task[] }) {
  const t = useT();
  const locale = useLocale();
  const delivered = tasks.filter((x) => x.status === 'delivered');
  const cash = delivered.reduce((n, x) => n + collected(x).cash, 0);
  return (
    <section aria-label={day} className="flex flex-col gap-2">
      <h2 className="flex items-baseline justify-between gap-2 text-body-lg font-semibold text-ink-900">
        <span>{day}</span>
        <span className="text-caption font-normal text-ink-600">
          {t('driver.history.daySummary', { count: delivered.length, cash: formatMoney(cash, locale) })}
        </span>
      </h2>
      <ul className={cn(card, 'divide-y divide-border-subtle p-0')}>
        {tasks.map((task) => {
          const money = collected(task);
          const a = addressOf(task);
          return (
            <li key={task.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="tnum font-semibold text-ink-900">
                  {task.order.orderNumber} <span className="font-normal text-ink-600">· {formatTime(finishedAt(task), locale)}</span>
                </p>
                <p className="truncate text-caption text-ink-600">
                  {task.restaurant.name}
                  {a?.street ? ` · ${a.street}` : ''}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StatusChip domain="assignment" value={task.status} size="sm" />
                {money.cash + money.terminal > 0 ? (
                  <span className="tnum text-caption text-ink-700">
                    {formatMoney(money.cash + money.terminal, locale)} · {t(money.cash ? 'driver.complete.modes.cash' : 'driver.complete.modes.terminal')}
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
