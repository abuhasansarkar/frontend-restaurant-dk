'use client';

import Link from 'next/link';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ClipboardList, Pause, Play, Search, Volume2, VolumeX } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button, IconButton } from '@/components/ui/button';
import { Dialog, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMoney, formatTime } from '@/lib/format';
import { useNow, useOrderAlarm } from '@/lib/merchant/alarm';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import {
  columnOf,
  pauseRestaurant,
  refreshOrders,
  resumeRestaurant,
  shortName,
  useActiveOrders,
  useMerchantRestaurant,
  useRestaurantRoom,
  useScheduledOrders,
  type BoardColumn,
  type MerchantOrder,
} from '@/lib/merchant/orders';
import { useSocketConnected } from '@/lib/realtime';
import { useHref, useLocale, useT } from '@/i18n/client';
import { OrderTicket } from './order-ticket';

const COLUMNS: BoardColumn[] = ['new', 'inProgress', 'ready', 'sent'];
type Filter = 'all' | 'delivery' | 'pickup';

/** Live connection dot: "Forbundet" / "Forbindelse mistet — prøver igen". */
export function ConnectionIndicator() {
  const t = useT();
  const connected = useSocketConnected();
  if (connected === null) return null;
  return (
    <span role="status" className={cn('inline-flex items-center gap-1.5 text-caption font-semibold', connected ? 'text-success-ink' : 'text-danger-ink')}>
      <span aria-hidden className={cn('size-2 rounded-full', connected ? 'bg-success' : 'bg-danger motion-safe:animate-pulse')} />
      {connected ? t('common.connected') : t('common.reconnecting')}
    </span>
  );
}

/** P01 — every open order in status columns, with the new-order alarm. */
export function LiveBoard() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const orders = useActiveOrders(rid);
  const scheduled = useScheduledOrders(rid);
  const restaurant = useMerchantRestaurant(rid);
  const connected = useSocketConnected();
  const now = useNow();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<BoardColumn>('new');
  const [announcement, setAnnouncement] = useState('');
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [showScheduled, setShowScheduled] = useState(false);

  const announced = useRef(new Set<string>());
  const onPlaced = useCallback(
    (payload: unknown) => {
      const p = (payload ?? {}) as { orderId?: string; orderNumber?: string; fulfilment?: string; totalOre?: number };
      if (p.orderId) {
        const ids = announced.current;
        if (ids.has(p.orderId)) return;
        if (ids.size >= 200) ids.delete(ids.values().next().value!);
        ids.add(p.orderId);
      }
      if (p.orderNumber) {
        setAnnouncement(
          t('merchant.board.announce', {
            number: p.orderNumber,
            fulfilment: p.fulfilment === 'pickup' ? t('merchant.fulfilment.pickup') : t('merchant.fulfilment.delivery'),
            total: typeof p.totalOre === 'number' ? formatMoney(p.totalOre, locale) : '',
          }),
        );
      }
      if (p.orderId) {
        const id = p.orderId;
        setFresh((s) => new Set(s).add(id));
        window.setTimeout(() => setFresh((s) => new Set([...s].filter((x) => x !== id))), 6000);
      }
    },
    [t, locale],
  );
  useRestaurantRoom(rid, onPlaced);

  const all = useMemo(() => orders.data ?? [], [orders.data]);
  const pending = all.filter((o) => o.status === 'placed').length;
  const alarm = useOrderAlarm(pending, t('merchant.board.newOrderTitle'));

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter(
      (o) =>
        (filter === 'all' || o.fulfilment === filter) &&
        (!q || o.orderNumber.toLowerCase().includes(q) || o.contact.name.toLowerCase().includes(q) || o.contact.phone.includes(q)),
    );
  }, [all, filter, query]);
  const byColumn = useMemo(() => {
    const map: Record<BoardColumn, MerchantOrder[]> = { new: [], inProgress: [], ready: [], sent: [] };
    for (const o of visible) {
      const col = columnOf(o.status);
      if (col) map[col].push(o);
    }
    map.new.reverse(); // newest new order on top
    return map;
  }, [visible]);

  const defaultPrep = restaurant.data?.prepMinutes ?? 20;
  const paused = restaurant.data?.computedStatus.state === 'paused' || !!restaurant.data?.pausedUntil;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.liveOrders')}
        className="mb-0"
        description={<ConnectionIndicator />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative">
              <span className="sr-only">{t('merchant.board.search')}</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-500" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('merchant.board.search')} className="w-56 pl-9" type="search" />
            </label>
            <div role="radiogroup" aria-label={t('merchant.board.type')} className="inline-flex rounded-md border border-border-strong bg-surface p-0.5">
              {(['all', 'delivery', 'pickup'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={filter === f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    'h-9 rounded px-3 text-caption font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
                    filter === f ? 'bg-ink-800 text-white' : 'text-ink-800 hover:bg-surface-sunken',
                  )}
                >
                  {t(`merchant.board.filter.${f}`)}
                </button>
              ))}
            </div>
            <IconButton
              label={alarm.soundOn ? t('kitchen.soundOn') : t('kitchen.soundOff')}
              variant="outline"
              aria-pressed={alarm.soundOn}
              onClick={() => alarm.setSoundOn(!alarm.soundOn)}
            >
              {alarm.soundOn ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
            </IconButton>
            {can('restaurant.pause') ? <PauseControl rid={rid} paused={paused} /> : null}
          </div>
        }
      />

      <p aria-live="assertive" className="sr-only">
        {announcement}
      </p>

      {alarm.blocked ? (
        <button type="button" onClick={alarm.unlock} className="rounded-md bg-brand-700 px-4 py-3 text-left font-semibold text-white hover:bg-brand-800">
          {t('merchant.board.enableSound')}
        </button>
      ) : null}
      {paused ? (
        <Alert tone="warning" title={t('merchant.board.pausedTitle')}>
          {restaurant.data?.pausedUntil
            ? t('merchant.board.pausedUntil', { time: formatDateTime(restaurant.data.pausedUntil, locale) })
            : t('merchant.board.pausedBody')}
        </Alert>
      ) : null}

      {orders.isPending ? (
        <div className="grid gap-4 lg:grid-cols-4">
          {COLUMNS.map((c) => (
            <Skeleton key={c} className="h-64 rounded-lg" />
          ))}
        </div>
      ) : orders.isError ? (
        <ErrorState error={orders.error} onRetry={() => orders.refetch()} />
      ) : (
        <>
          <div role="tablist" aria-label={t('merchant.board.columns')} className="flex gap-1 overflow-x-auto rounded-md bg-surface-sunken p-1 lg:hidden">
            {COLUMNS.map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={tab === c}
                aria-controls={`col-${c}`}
                onClick={() => setTab(c)}
                className={cn(
                  'h-10 flex-1 rounded px-3 text-caption font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-brand-600',
                  tab === c ? 'bg-surface text-ink-900 shadow-e1' : 'text-ink-600',
                  c === 'new' && byColumn.new.length > 0 && tab !== c && 'text-brand-800 motion-safe:animate-pulse',
                )}
              >
                {t(`merchant.board.col.${c}`)} {byColumn[c].length}
              </button>
            ))}
          </div>
          <div className={cn('grid gap-4 lg:grid-cols-4', connected === false && 'opacity-80')}>
            {COLUMNS.map((c) => (
              <section
                key={c}
                id={`col-${c}`}
                aria-labelledby={`col-${c}-title`}
                className={cn('flex min-w-0 flex-col gap-3 rounded-lg bg-surface-sunken/60 p-2 lg:min-h-[60dvh]', tab !== c && 'hidden lg:flex')}
              >
                <h2 id={`col-${c}-title`} className="flex items-center justify-between px-2 pt-1 text-body font-bold text-ink-900">
                  {t(`merchant.board.col.${c}`)}
                  <span className="tnum rounded-full bg-surface px-2 text-caption text-ink-800">{byColumn[c].length}</span>
                </h2>
                {byColumn[c].length === 0 ? (
                  <p className="px-2 py-6 text-center text-caption text-ink-500">{t(`merchant.board.empty.${c}`)}</p>
                ) : (
                  byColumn[c].map((o) => <OrderTicket key={o.id} order={o} now={now} defaultPrep={defaultPrep} highlight={fresh.has(o.id)} />)
                )}
              </section>
            ))}
          </div>
          {all.length === 0 ? (
            <EmptyState
              icon={<ClipboardList />}
              title={t('merchant.board.noneTitle')}
              body={paused ? t('merchant.board.pausedBody') : t('merchant.board.noneBody')}
              className="py-6"
            />
          ) : null}
        </>
      )}

      <footer className="flex flex-wrap items-center gap-4 border-t border-border-subtle pt-3 text-body">
        <Button variant="ghost" onClick={() => setShowScheduled(true)} disabled={!scheduled.data?.length}>
          <CalendarClock aria-hidden />
          {t('merchant.board.scheduled', { count: scheduled.data?.length ?? 0 })}
        </Button>
        <Link href={href(`/merchant/${rid}/orders/history`)} className="font-semibold text-brand-800 underline-offset-4 hover:underline">
          {t('merchant.board.toHistory')}
        </Link>
      </footer>

      <Sheet open={showScheduled} onOpenChange={setShowScheduled}>
        <SheetContent title={t('merchant.board.scheduledTitle')}>
          <ul className="flex flex-col divide-y divide-border-subtle">
            {(scheduled.data ?? []).map((o) => (
              <li key={o.id}>
                <Link href={href(`/merchant/${rid}/orders/${o.id}`)} className="flex items-center justify-between gap-3 py-3 hover:bg-surface-sunken">
                  <span>
                    <span className="tnum block font-semibold text-ink-900">{o.orderNumber}</span>
                    <span className="block text-caption text-ink-600">
                      {shortName(o.contact.name)} · {t(`merchant.fulfilment.${o.fulfilment}`)}
                    </span>
                  </span>
                  <span className="tnum text-caption font-semibold text-ink-800">{o.scheduledFor ? formatTime(o.scheduledFor, locale) : ''}</span>
                </Link>
              </li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const PAUSE_CHOICES = [15, 30, 60, 120];

/** Pause new orders for a while, or resume (M04). */
export function PauseControl({ rid, paused }: { rid: string; paused: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function act(minutes: number | 'resume' | null) {
    setBusy(true);
    try {
      if (minutes === 'resume') await resumeRestaurant(rid);
      else await pauseRestaurant(rid, minutes);
      toast.success({ title: minutes === 'resume' ? t('merchant.pause.resumed') : t('merchant.pause.paused') });
      setOpen(false);
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err) });
    } finally {
      setBusy(false);
      refreshOrders(queryClient, rid);
    }
  }

  if (paused)
    return (
      <Button variant="secondary" loading={busy} onClick={() => act('resume')}>
        <Play aria-hidden />
        {t('merchant.pause.resume')}
      </Button>
    );
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Pause aria-hidden />
        {t('merchant.pause.pause')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="sm" title={t('merchant.pause.title')} description={t('merchant.pause.body')}>
          <div className="grid grid-cols-2 gap-2">
            {PAUSE_CHOICES.map((m) => (
              <Button key={m} variant="outline" size="lg" disabled={busy} onClick={() => act(m)}>
                {t('merchant.pause.for', { minutes: m })}
              </Button>
            ))}
            <Button variant="dark" size="lg" className="col-span-2" disabled={busy} onClick={() => act(null)}>
              {t('merchant.pause.untilResumed')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
