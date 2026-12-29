'use client';

import Link from 'next/link';
import { Bike, CalendarClock, MessageCircle, ShoppingBag, Siren } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { StatusChip } from '@/components/ui/status-chip';
import { cn } from '@/lib/cn';
import { formatMoney, formatTime } from '@/lib/format';
import { ACCEPT_WINDOW_MS, itemCount, shortName, type MerchantOrder } from '@/lib/merchant/orders';
import { translateDynamic } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { useMerchant } from '@/components/shell/merchant-area';
import { OrderActions } from './order-actions';

/** "Levering" / "Afhentning" with its icon. */
export function FulfilmentTag({ fulfilment, className }: { fulfilment: MerchantOrder['fulfilment']; className?: string }) {
  const t = useT();
  const Icon = fulfilment === 'delivery' ? Bike : ShoppingBag;
  return (
    <span className={cn('inline-flex items-center gap-1 text-caption font-semibold text-ink-800', className)}>
      <Icon aria-hidden className="size-4" />
      {t(`merchant.fulfilment.${fulfilment}`)}
    </span>
  );
}

/** Payment method + payment status, e.g. "Betal ved afhentning · Ubetalt". */
export function PaymentTag({ payment }: { payment: MerchantOrder['payment'] }) {
  const t = useT();
  if (!payment) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-caption text-ink-600">{translateDynamic(t, `method.${payment.method}`, payment.method)}</span>
      <StatusChip domain="payment" value={payment.status} size="sm" />
    </span>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${pad(Math.floor((ms % 60_000) / 1000))}`;

/** Time left to answer a new order (D9). */
export function Countdown({ order, now }: { order: MerchantOrder; now: number | null }) {
  const t = useT();
  if (order.status !== 'placed' || !order.releasedAt || now === null) return null;
  const age = now - new Date(order.releasedAt).getTime();
  const left = Math.max(0, ACCEPT_WINDOW_MS - age);
  const tone = age >= 7 * 60_000 ? 'text-danger-ink' : age >= 5 * 60_000 ? 'text-warning-ink' : 'text-ink-600';
  return <span className={cn('tnum text-caption font-semibold', tone)}>{t('merchant.board.expiresIn', { time: clock(left) })}</span>;
}

/** One order on the live board (OrderTicket, 02 §2.6). */
export function OrderTicket({ order: o, now, defaultPrep, highlight }: { order: MerchantOrder; now: number | null; defaultPrep: number; highlight?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid } = useMerchant();
  const count = itemCount(o);
  const placedAt = o.releasedAt ?? o.createdAt;

  return (
    <article
      aria-labelledby={`ticket-${o.id}`}
      className={cn(
        'flex flex-col gap-3 rounded-lg border bg-surface p-4 shadow-e1 transition-shadow',
        o.status === 'placed' ? 'border-brand-600' : 'border-border-subtle',
        highlight && 'ring-2 ring-brand-500 motion-safe:animate-pulse',
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={`ticket-${o.id}`} className="tnum text-h3 font-bold whitespace-nowrap text-ink-900">
            <Link
              href={href(`/merchant/${rid}/orders/${o.id}`)}
              className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
            >
              {o.orderNumber}
            </Link>
          </h3>
          <FulfilmentTag fulfilment={o.fulfilment} />
        </div>
        <div className="flex flex-col items-end gap-1">
          <StatusChip domain="order" value={o.status} size="sm" live={o.status === 'placed'} />
          {o.unreadMessages ? (
            <Badge tone="action" size="sm">
              <MessageCircle aria-hidden className="size-3.5" />
              {t('merchant.board.messages', { count: o.unreadMessages })}
            </Badge>
          ) : null}
          {o.minAge ? (
            <Badge tone="warning" size="sm">
              {o.minAge}+
            </Badge>
          ) : null}
          {o.escalatedAt && o.status === 'placed' ? (
            <Badge tone="danger" size="sm">
              <Siren aria-hidden className="size-3.5" />
              {t('merchant.board.escalated')}
            </Badge>
          ) : null}
        </div>
      </header>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body">
        <dt className="sr-only">{t('merchant.order.placed')}</dt>
        <dd className="col-span-2 flex flex-wrap items-center gap-x-3 text-caption text-ink-600">
          <span className="tnum">{formatTime(placedAt, locale)}</span>
          {o.scheduledFor ? (
            <span className="inline-flex items-center gap-1 font-semibold text-ink-800">
              <CalendarClock aria-hidden className="size-4" />
              {t('merchant.board.scheduledFor', { time: formatTime(o.scheduledFor, locale) })}
            </span>
          ) : null}
          <Countdown order={o} now={now} />
          {o.estimatedReadyAt && ['accepted', 'preparing'].includes(o.status) ? (
            <span className="tnum">{t('merchant.board.readyAt', { time: formatTime(o.estimatedReadyAt, locale) })}</span>
          ) : null}
        </dd>
        <dt className="sr-only">{t('merchant.order.customer')}</dt>
        <dd className="col-span-2 font-semibold text-ink-900">{shortName(o.contact.name)}</dd>
        <dt className="sr-only">{t('merchant.order.items')}</dt>
        <dd className="col-span-2 flex items-baseline justify-between gap-2">
          <span className="text-ink-800">{t('merchant.order.itemCount', { count })}</span>
          <span className="tnum font-bold text-ink-900">{formatMoney(o.totalOre, locale)}</span>
        </dd>
      </dl>
      <PaymentTag payment={o.payment} />
      {o.fulfilment === 'delivery' && !['placed'].includes(o.status) ? (
        <p className="text-caption text-ink-800">
          {t('merchant.board.driver')}{' '}
          <span className="font-semibold text-ink-900">
            {o.delivery && o.delivery.status !== 'unassigned' ? (o.delivery.driver.name ?? t('merchant.assign.unnamed')) : '—'}
          </span>
          {o.delivery?.status === 'failed' && o.delivery.failReason ? (
            <span className="block text-warning-ink">{translateDynamic(t, `merchant.failReason.${o.delivery.failReason}`, o.delivery.failReason)}</span>
          ) : null}
        </p>
      ) : null}
      {o.note ? <p className="rounded-md bg-warning-tint px-3 py-2 text-caption text-warning-ink">“{o.note}”</p> : null}
      <div>
        <OrderActions order={o} layout="ticket" defaultPrep={defaultPrep} />
      </div>
    </article>
  );
}
