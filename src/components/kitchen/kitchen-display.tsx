'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Bike, Check, ShoppingBag, TriangleAlert } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { KdsShell } from '@/components/shell/kds-shell';
import { displayName, primaryRole, staffRestaurants, useSession } from '@/lib/auth/session';
import { cn } from '@/lib/cn';
import { formatTime } from '@/lib/format';
import { useNow, useOrderAlarm } from '@/lib/merchant/alarm';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import {
  kitchenKey,
  latenessOf,
  runKitchenAction,
  useKitchenQueue,
  useKitchenRoom,
  useWakeLock,
  type KitchenAction,
  type KitchenTicket,
  type Lateness,
} from '@/lib/merchant/kitchen';
import { translateDynamic } from '@/i18n/translate';
import { useLocale, useT } from '@/i18n/client';

const BORDER: Record<Lateness, string> = {
  new: 'border-kds-accent motion-safe:animate-pulse',
  ok: 'border-white/15',
  warn: 'border-kds-warn',
  late: 'border-kds-danger',
  ready: 'border-kds-ok',
  cancelled: 'border-kds-danger',
};
const LABEL_TONE: Record<Lateness, string> = {
  new: 'bg-kds-accent text-kds-bg',
  ok: 'bg-white/10 text-kds-text',
  warn: 'bg-kds-warn text-kds-bg',
  late: 'bg-kds-danger text-kds-bg',
  ready: 'bg-kds-ok text-kds-bg',
  cancelled: 'bg-kds-danger text-kds-bg',
};
const PREP_CHOICES = [10, 15, 20, 30, 45];

/** P04 — the kitchen's queue: big tickets by due time, one tap per step. */
export function KitchenDisplay() {
  const t = useT();
  const { rid } = useParams<{ rid: string }>();
  const session = useSession();
  const restaurant = session.data ? staffRestaurants(session.data).find((r) => r.id === rid) : undefined;
  const role = restaurant && primaryRole(restaurant.roles);
  // A paired kitchen screen is not a person: it only shows the restaurant.
  const viewer = session.data?.user.kind === 'person' && role ? `${displayName(session.data)} · ${t(`role.${role}`)}` : undefined;
  const queue = useKitchenQueue(rid);
  useKitchenRoom(rid);
  useWakeLock();
  const deviceNow = useNow();
  const now = deviceNow === null ? null : deviceNow + (queue.data?.skew ?? 0);
  const tickets = queue.data?.tickets ?? [];
  const attention = tickets.filter((k) => k.status === 'placed' || k.cancelled).length;
  const alarm = useOrderAlarm(attention, t('merchant.board.newOrderTitle'));
  const open = tickets.filter((k) => !k.cancelled && k.status !== 'ready').length;

  return (
    <KdsShell restaurantName={restaurant?.name} viewer={viewer} queueCount={open}>
      {alarm.blocked ? (
        <button type="button" onClick={alarm.unlock} className="mb-4 w-full rounded-md bg-kds-accent px-4 py-3 text-left text-body-lg font-bold text-kds-bg">
          {t('merchant.board.enableSound')}
        </button>
      ) : null}
      {queue.isPending ? (
        <p className="py-20 text-center text-h2 text-kds-muted">{t('common.loading')}</p>
      ) : queue.isError && !queue.data ? (
        <div className="flex flex-col items-center gap-4 py-20 text-center">
          <p className="text-h2 font-semibold">{merchantErrorMessage(t, queue.error)}</p>
          <button type="button" onClick={() => queue.refetch()} className="h-14 rounded-md bg-kds-accent px-6 text-body-lg font-bold text-kds-bg">
            {t('common.retry')}
          </button>
        </div>
      ) : tickets.length === 0 ? (
        <p className="py-24 text-center text-h1 font-semibold text-kds-muted">{t('kitchen.empty')}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4 min-[1920px]:text-[1.15rem]">
          {tickets.map((k) => (
            <li key={k.id} className="flex">
              <Ticket rid={rid} ticket={k} now={now} />
            </li>
          ))}
        </ul>
      )}
    </KdsShell>
  );
}

function Ticket({ rid, ticket: k, now }: { rid: string; ticket: KitchenTicket; now: number | null }) {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [choosePrep, setChoosePrep] = useState(false);
  const state = latenessOf(k, now);
  const name = (v: { name: string; nameEn: string | null }) => (locale === 'en' && v.nameEn ? v.nameEn : v.name);
  const active = k.status === 'accepted' || k.status === 'preparing';
  const FulfilmentIcon = k.fulfilment === 'delivery' ? Bike : ShoppingBag;

  const start = k.acceptedAt ?? k.releasedAt ?? k.placedAt;
  const progress =
    now !== null && k.dueAt && active
      ? Math.min(1, Math.max(0, (now - new Date(start).getTime()) / Math.max(1, new Date(k.dueAt).getTime() - new Date(start).getTime())))
      : null;
  const minutesIn = now !== null ? Math.max(0, Math.floor((now - new Date(start).getTime()) / 60_000)) : null;

  async function run(action: KitchenAction, key: string) {
    setBusy(key);
    try {
      await runKitchenAction(rid, k, action);
      setChoosePrep(false);
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err) });
    } finally {
      setBusy(null);
      void queryClient.invalidateQueries({ queryKey: kitchenKey(rid) });
    }
  }

  const label =
    state === 'cancelled'
      ? t('kitchen.cancelled')
      : state === 'late'
        ? t('kitchen.late')
        : state === 'warn'
          ? t('kitchen.soon')
          : translateDynamic(t, `status.order.${k.status}`, k.status);
  const big =
    'flex h-16 w-full items-center justify-center gap-2 rounded-lg text-h3 font-bold uppercase focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60';
  const contains = k.allergens.filter((a) => a.level === 'contains');
  const may = k.allergens.filter((a) => a.level === 'may_contain');
  const allergenName = (code: string) => translateDynamic(t, `kitchen.allergens.${code}`, code);

  return (
    <article
      aria-labelledby={`kt-${k.id}`}
      className={cn('relative flex w-full flex-col gap-3 overflow-hidden rounded-xl border-4 bg-kds-surface p-4', BORDER[state])}
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 id={`kt-${k.id}`} className="tnum text-h2 font-bold">
            {k.orderNumber}
          </h2>
          <p className="flex items-center gap-1.5 text-body text-kds-muted">
            <FulfilmentIcon aria-hidden className="size-5" />
            {t(`merchant.fulfilment.${k.fulfilment}`)}
          </p>
        </div>
        <span className={cn('rounded-md px-2.5 py-1 text-caption font-bold uppercase', LABEL_TONE[state])}>{label}</span>
      </header>

      {k.dueAt && !k.cancelled ? (
        <div className="flex flex-col gap-1">
          <p className="tnum text-body-lg font-semibold">
            {k.status === 'ready' ? t('kitchen.readySince', { time: formatTime(k.dueAt, locale) }) : t('kitchen.due', { time: formatTime(k.dueAt, locale) })}
          </p>
          {progress !== null ? (
            <div className="flex items-center gap-2">
              <span aria-hidden className="h-2 flex-1 rounded-full bg-white/10">
                <span
                  className={cn('block h-2 rounded-full', state === 'late' ? 'bg-kds-danger' : state === 'warn' ? 'bg-kds-warn' : 'bg-kds-ok')}
                  style={{ width: `${progress * 100}%` }}
                />
              </span>
              <span className="tnum text-caption text-kds-muted">{t('kitchen.minutesOf', { n: minutesIn ?? 0, total: k.prepMinutes })}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      <ul className="flex flex-col divide-y divide-white/10 border-y border-white/10">
        {k.items.map((item) => {
          const content = (
            <>
              <span className="tnum min-w-8 text-h3 font-bold">{item.qty}×</span>
              <span className="flex-1">
                <span className={cn('block text-h3 font-semibold', item.doneAt && 'text-kds-muted line-through')}>
                  {name(item)}
                  {item.variant ? <span className="font-normal"> ({name(item.variant)})</span> : null}
                  {item.minAge ? <span className="ml-2 rounded bg-kds-warn/20 px-1.5 text-body font-bold text-kds-warn">{item.minAge}+</span> : null}
                </span>
                {item.forName ? (
                  <span className="block pl-2 text-body-lg font-semibold text-kds-accent">{t('kitchen.forName', { name: item.forName })}</span>
                ) : null}
                {item.modifiers.length ? <span className="block pl-2 text-body-lg text-kds-muted">+ {item.modifiers.map(name).join(', ')}</span> : null}
                {item.components.map((c, i) => (
                  <span key={i} className="block pl-2 text-body-lg text-kds-muted">
                    {c.qty}× {name(c)}
                    {c.variant ? ` (${name(c.variant)})` : ''}
                  </span>
                ))}
                {item.note ? <span className="mt-1 block rounded bg-kds-warn/20 px-2 py-1 text-body text-kds-warn">“{item.note}”</span> : null}
              </span>
              {active ? (
                <span
                  aria-hidden
                  className={cn(
                    'mt-1 flex size-8 items-center justify-center rounded-md border-2',
                    item.doneAt ? 'border-kds-ok bg-kds-ok text-kds-bg' : 'border-white/30',
                  )}
                >
                  {item.doneAt ? <Check className="size-5" /> : null}
                </span>
              ) : null}
            </>
          );
          return (
            <li key={item.id}>
              {active ? (
                <button
                  type="button"
                  aria-pressed={!!item.doneAt}
                  disabled={busy !== null}
                  onClick={() => run({ kind: 'itemDone', itemId: item.id, done: !item.doneAt }, `item-${item.id}`)}
                  className="flex min-h-14 w-full items-start gap-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-kds-accent"
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-start gap-3 py-2">{content}</div>
              )}
            </li>
          );
        })}
      </ul>

      {k.note ? (
        <p className="rounded-md bg-kds-warn/20 px-3 py-2 text-body-lg text-kds-warn">
          <span className="font-bold">{t('merchant.order.note')}:</span> “{k.note}”
        </p>
      ) : null}
      {contains.length || may.length ? (
        <p className="flex items-start gap-2 rounded-md border border-kds-warn/50 px-3 py-2 text-body text-kds-warn">
          <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span>
            {contains.length ? (
              <span className="block">
                <span className="font-bold">{t('kitchen.contains')}:</span> {contains.map((a) => allergenName(a.code)).join(', ')}
              </span>
            ) : null}
            {may.length ? (
              <span className="block">
                <span className="font-bold">{t('kitchen.mayContain')}:</span> {may.map((a) => allergenName(a.code)).join(', ')}
              </span>
            ) : null}
          </span>
        </p>
      ) : null}

      <div className="mt-auto flex flex-col gap-2">
        {k.cancelled ? (
          <button type="button" disabled={busy !== null} onClick={() => run({ kind: 'acknowledge' }, 'ack')} className={cn(big, 'bg-white text-kds-bg')}>
            <Check aria-hidden className="size-6" />
            {t('kitchen.ack')}
          </button>
        ) : k.status === 'placed' ? (
          <>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => run({ kind: 'accept', prepMinutes: k.prepMinutes }, 'accept')}
              className={cn(big, 'bg-kds-accent text-kds-bg')}
            >
              {t('kitchen.accept', { minutes: k.prepMinutes })}
            </button>
            {choosePrep ? (
              <div role="group" aria-label={t('merchant.prep.title')} className="grid grid-cols-5 gap-1">
                {PREP_CHOICES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => run({ kind: 'accept', prepMinutes: m }, 'accept')}
                    className="h-14 rounded-md bg-white/10 text-body-lg font-bold hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-kds-accent"
                  >
                    {m}
                  </button>
                ))}
              </div>
            ) : (
              <button type="button" onClick={() => setChoosePrep(true)} className="h-12 rounded-md text-body font-semibold text-kds-muted hover:bg-white/10">
                {t('merchant.actions.otherPrep')}
              </button>
            )}
          </>
        ) : k.status === 'accepted' ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => run({ kind: 'status', to: 'preparing' }, 'status')}
            className={cn(big, 'bg-white/15 text-kds-text')}
          >
            {t('kitchen.start')}
          </button>
        ) : k.status === 'preparing' ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => run({ kind: 'status', to: 'ready' }, 'status')}
            className={cn(big, 'bg-kds-ok text-kds-bg')}
          >
            <Check aria-hidden className="size-6" />
            {t('kitchen.ready')}
          </button>
        ) : null}
      </div>

      {k.cancelled ? (
        <p
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-1/3 -rotate-6 bg-kds-danger/90 py-3 text-center text-h1 font-black tracking-widest text-white uppercase"
        >
          {t('kitchen.cancelled')}
        </p>
      ) : null}
    </article>
  );
}
