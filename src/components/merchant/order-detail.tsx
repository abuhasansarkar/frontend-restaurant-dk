'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Eye, MapPin, Phone, Printer } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { usePrintOrder } from './print';
import { useMerchant } from '@/components/shell/merchant-area';
import { isApiError } from '@/lib/api/errors';
import { choiceLabel } from '@/lib/customer/combo';
import { nameOf } from '@/lib/customer/localized';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMoney, formatPhone, formatTime, maskPhone } from '@/lib/format';
import { FINAL_STATUSES, refreshOrders, useMerchantOrder, useMerchantRestaurant, useRestaurantRoom, type MerchantOrderDetail } from '@/lib/merchant/orders';
import { translateDynamic } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { OrderChatButton } from '@/components/order-chat';
import { OrderActions } from './order-actions';
import { FulfilmentTag } from './order-ticket';

const DAY = 86_400_000;

function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  const id = `s-${title.replace(/\W+/g, '-')}`;
  return (
    <section aria-labelledby={id} className={cn('flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1', className)}>
      <h2 id={id} className="text-h3 font-bold text-ink-900">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** P02 — everything about one order, and every action its status allows. */
export function OrderDetail() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const { orderId } = useParams<{ orderId: string }>();
  const order = useMerchantOrder(rid, orderId);
  const restaurant = useMerchantRestaurant(rid);
  useRestaurantRoom(rid);
  const print = usePrintOrder();
  const queryClient = useQueryClient();

  if (order.isPending) return <Skeleton className="h-96 rounded-lg" />;
  if (order.isError) {
    if (isApiError(order.error) && order.error.status === 404)
      return <EmptyState title={t('merchant.order.notFound')} body={t('merchant.order.notFoundBody')} />;
    return <ErrorState error={order.error} onRetry={() => order.refetch()} variant="page" />;
  }
  const o = order.data;
  const back = href(`/merchant/${rid}/orders`);

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PageHeader
        className="mb-0"
        title={
          <span className="flex flex-wrap items-center gap-3">
            {t('merchant.order.title', { number: o.orderNumber })}
            <StatusChip domain="order" value={o.status} live={o.status === 'placed'} />
          </span>
        }
        breadcrumb={[{ label: t('nav.liveOrders'), href: back }, { label: o.orderNumber }]}
        backHref={back}
        backLabel={t('nav.liveOrders')}
        description={
          <span className="flex flex-wrap items-center gap-3 text-body text-ink-600">
            <FulfilmentTag fulfilment={o.fulfilment} />
            <span className="tnum">{formatDateTime(o.createdAt, locale)}</span>
            {o.scheduledFor ? (
              <span className="font-semibold text-ink-800">{t('merchant.board.scheduledFor', { time: formatDateTime(o.scheduledFor, locale) })}</span>
            ) : null}
          </span>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {can('order.message') ? (
              <OrderChatButton
                orderId={o.id}
                restaurantId={rid}
                title={`${o.contact.name} · ${o.orderNumber}`}
                unread={o.unreadMessages}
                onRead={() => refreshOrders(queryClient, rid)}
              />
            ) : null}
            <Button variant="outline" onClick={() => print(o.id, 'kitchen')}>
              <Printer aria-hidden />
              {t('merchant.print.kitchen')}
            </Button>
            <Button variant="outline" onClick={() => print(o.id, 'slip')}>
              <Printer aria-hidden />
              {t('merchant.print.slip')}
            </Button>
          </div>
        }
      />

      {o.status === 'delivery_failed' && o.delivery ? (
        <Alert tone="warning" title={t('merchant.order.failedTitle', { name: o.delivery.driver.name ?? t('merchant.assign.unnamed') })}>
          {o.delivery.failReason ? translateDynamic(t, `merchant.failReason.${o.delivery.failReason}`, o.delivery.failReason) : null}
        </Alert>
      ) : null}
      {o.cancelReason && FINAL_STATUSES.has(o.status) ? (
        <Alert tone="info" title={translateDynamic(t, `status.order.${o.status}`, o.status)}>
          {translateDynamic(t, `merchant.reject.reasons.${o.cancelReason}`, translateDynamic(t, `merchant.cancel.reasons.${o.cancelReason}`, o.cancelReason))}
          {o.cancelNote ? ` — “${o.cancelNote}”` : null}
        </Alert>
      ) : null}

      {o.minAge && !FINAL_STATUSES.has(o.status) ? <Alert tone="warning">{t('merchant.idCheck.notice', { age: o.minAge })}</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-6">
          <Items order={o} />
          <Changes order={o} />
          <Timeline order={o} />
        </div>
        <div className="flex flex-col gap-6">
          <Customer order={o} />
          <Payment order={o} />
          {o.fulfilment === 'delivery' ? (
            <Section title={t('merchant.order.driver')}>
              {o.delivery && o.delivery.status !== 'unassigned' ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="font-semibold text-ink-900">{o.delivery.driver.name ?? t('merchant.assign.unnamed')}</p>
                  <StatusChip domain="assignment" value={o.delivery.status} size="sm" />
                </div>
              ) : (
                <p className="text-body text-ink-600">{t('merchant.order.noDriver')}</p>
              )}
              {o.delivery?.handover ? <p className="text-caption text-ink-700">{t(`merchant.handover.${o.delivery.handover}`)}</p> : null}
              {o.delivery?.idCheckedAt ? <p className="text-caption text-ink-700">{t('merchant.idCheck.done')}</p> : null}
              {o.estimatedDeliveryAt && !FINAL_STATUSES.has(o.status) ? (
                <p className="tnum text-caption text-ink-600">{t('merchant.order.eta', { time: formatTime(o.estimatedDeliveryAt, locale) })}</p>
              ) : null}
            </Section>
          ) : null}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border-subtle bg-surface/95 px-4 py-3 shadow-e3 backdrop-blur md:left-20 xl:left-66 print:hidden">
        <OrderActions order={o} layout="bar" defaultPrep={restaurant.data?.prepMinutes ?? o.prepMinutes ?? 20} onDone={() => void order.refetch()} />
      </div>
    </div>
  );
}

function Items({ order: o }: { order: MerchantOrderDetail }) {
  const t = useT();
  const locale = useLocale();
  const rows: [string, number][] = [
    [t('merchant.order.subtotal'), o.itemsSubtotalOre ?? o.totalOre],
    ...(o.deliveryFeeOre ? ([[t('merchant.order.deliveryFee'), o.deliveryFeeOre]] as [string, number][]) : []),
    ...(o.serviceFeeOre ? ([[t('merchant.order.serviceFee'), o.serviceFeeOre]] as [string, number][]) : []),
    ...(o.discountOre ? ([[t('merchant.order.discount'), -o.discountOre]] as [string, number][]) : []),
    [t('merchant.order.commission'), 0],
  ];
  return (
    <Section title={t('merchant.order.items')}>
      <ul className="flex flex-col divide-y divide-border-subtle">
        {o.items.map((item) => (
          <li key={item.id} className="tnum flex justify-between gap-3 py-3 text-body">
            <span className="min-w-0">
              <span className="font-semibold text-ink-900">
                {item.qty} × {nameOf(locale, item)}
              </span>
              {item.variant ? <span className="text-ink-800"> ({nameOf(locale, item.variant)})</span> : null}
              {item.minAge ? (
                <Badge tone="warning" size="sm" className="ml-2">
                  {item.minAge}+
                </Badge>
              ) : null}
              {item.forName ? <span className="block text-caption font-semibold text-brand-800">{t('kitchen.forName', { name: item.forName })}</span> : null}
              {item.options.length ? <span className="block text-caption text-ink-600">{item.options.map((op) => nameOf(locale, op)).join(', ')}</span> : null}
              {item.combo?.components?.length ? (
                <ul className="mt-0.5 text-caption text-ink-700">
                  {item.combo.components.map((c, i) => (
                    <li key={`${c.choiceId}-${i}`}>· {choiceLabel(locale, c, c.qty)}</li>
                  ))}
                </ul>
              ) : null}
              {item.note ? <span className="mt-1 block rounded bg-warning-tint px-2 py-1 text-caption text-warning-ink">“{item.note}”</span> : null}
            </span>
            <span className="shrink-0 text-ink-900">{formatMoney(item.lineTotalOre, locale)}</span>
          </li>
        ))}
      </ul>
      {o.note ? (
        <p className="rounded-md bg-warning-tint px-3 py-2 text-body text-warning-ink">
          <span className="font-semibold">{t('merchant.order.note')}:</span> “{o.note}”
        </p>
      ) : null}
      <dl className="tnum flex flex-col gap-1 border-t border-border-subtle pt-3 text-body">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 text-ink-800">
            <dt>{label}</dt>
            <dd>{formatMoney(value, locale)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-3 text-body-lg font-bold text-ink-900">
          <dt>{t('merchant.order.total')}</dt>
          <dd>{formatMoney(o.totalOre, locale)}</dd>
        </div>
      </dl>
    </Section>
  );
}

/** F34: what was taken off or replaced, and the money that goes back to an online payer. */
function Changes({ order: o }: { order: MerchantOrderDetail }) {
  const t = useT();
  const locale = useLocale();
  if (!o.changes.length) return null;
  return (
    <Section title={t('merchant.change.history')}>
      <ul className="flex flex-col gap-3">
        {o.changes.map((c) => (
          <li key={c.id} className="text-body text-ink-800">
            <span className="tnum text-caption text-ink-600">{formatDateTime(c.at, locale)}</span>
            {c.lines.map((line, i) => (
              <span key={i} className="block">
                {line.kind === 'replaced' && line.replacement
                  ? t('merchant.change.replaced', { item: nameOf(locale, line), by: nameOf(locale, line.replacement) })
                  : line.kind === 'removed'
                    ? t('merchant.change.removed', { item: nameOf(locale, line) })
                    : t('merchant.change.reduced', { item: nameOf(locale, line), from: line.qtyBefore, to: line.qtyAfter })}
              </span>
            ))}
            {c.refundOre ? (
              <span className="tnum block font-semibold text-ink-900">
                {t(c.refundedAt ? 'merchant.change.refunded' : 'merchant.change.refunding', { amount: formatMoney(c.refundOre, locale) })}
              </span>
            ) : c.amountOre ? (
              <span className="tnum block font-semibold text-ink-900">{t('merchant.change.lower', { amount: formatMoney(c.amountOre, locale) })}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Customer({ order: o }: { order: MerchantOrderDetail }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  const closedAt = o.closedAt ? new Date(o.closedAt).getTime() : null;
  // D15: contact details are hidden 24 h after the order finished. Decided on the first render only.
  const [masked] = useState(() => closedAt !== null && Date.now() - closedAt > DAY);
  const a = o.address;
  return (
    <Section title={t('merchant.order.customer')}>
      <p className="font-semibold text-ink-900">{o.contact.name}</p>
      {o.contact.phone ? (
        masked ? (
          <p className="text-body text-ink-800">
            <span aria-hidden>{maskPhone(o.contact.phone)}</span>
            <span className="sr-only">{t('merchant.order.phoneHidden')}</span>
          </p>
        ) : shown ? (
          <a href={`tel:${o.contact.phone}`} className="inline-flex items-center gap-2 font-semibold text-brand-800 underline-offset-4 hover:underline">
            <Phone aria-hidden className="size-4" />
            {formatPhone(o.contact.phone)}
          </a>
        ) : (
          <Button variant="outline" size="sm" className="self-start" onClick={() => setShown(true)}>
            <Eye aria-hidden />
            {t('merchant.order.showPhone', { masked: maskPhone(o.contact.phone) })}
          </Button>
        )
      ) : null}
      {a ? (
        <p className="flex items-start gap-2 text-body text-ink-800">
          <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-ink-500" />
          <span>
            {a.street} {masked ? '' : a.houseNo}
            {!masked && (a.floor || a.door) ? `, ${[a.floor ? `${a.floor}.` : null, a.door].filter(Boolean).join(' ')}` : ''}
            <br />
            {a.postcode} {a.city}
            {a.instructions && !masked ? <span className="mt-1 block text-caption text-ink-600">“{a.instructions}”</span> : null}
          </span>
        </p>
      ) : null}
      {masked ? <p className="text-caption text-ink-500">{t('merchant.order.masked')}</p> : null}
    </Section>
  );
}

function Payment({ order: o }: { order: MerchantOrderDetail }) {
  const t = useT();
  const locale = useLocale();
  const p = o.payment;
  if (!p) return null;
  return (
    <Section title={t('merchant.order.payment')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-body text-ink-800">{translateDynamic(t, `method.${p.method}`, p.method)}</span>
        <StatusChip domain="payment" value={p.status} size="sm" />
      </div>
      {o.fulfilment === 'delivery' && p.status === 'unpaid' ? <p className="text-caption text-ink-600">{t('merchant.order.collectedByDriver')}</p> : null}
      {p.collectionDifferenceOre ? (
        <p className={cn('tnum text-caption font-semibold', p.collectionDifferenceOre > 0 ? 'text-success-ink' : 'text-warning-ink')}>
          {t('merchant.order.difference', {
            amount: `${p.collectionDifferenceOre > 0 ? '+' : '−'}${formatMoney(Math.abs(p.collectionDifferenceOre), locale)}`,
          })}
        </p>
      ) : null}
      {o.transactions.length ? (
        <ul className="tnum flex flex-col gap-1 border-t border-border-subtle pt-2 text-caption text-ink-800">
          {o.transactions.map((tx) => (
            <li key={tx.id} className="flex justify-between gap-2">
              <span>
                {translateDynamic(t, `merchant.tx.${tx.type}`, tx.type)}
                {tx.terminalRef ? ` · ${tx.terminalRef}` : ''} · {formatTime(tx.createdAt, locale)}
              </span>
              <span>{formatMoney(tx.amountOre, locale)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {o.refunds.length ? (
        <ul className="tnum flex flex-col gap-1 border-t border-border-subtle pt-2 text-caption text-danger-ink">
          {o.refunds.map((r) => (
            <li key={r.id} className="flex justify-between gap-2">
              <span>
                {t('merchant.order.refunded')}: {r.reason}
                {r.method ? ` (${t(`merchant.refund.methods.${r.method}`)})` : ''}
              </span>
              <span>−{formatMoney(r.amountOre, locale)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

function Timeline({ order: o }: { order: MerchantOrderDetail }) {
  const t = useT();
  const locale = useLocale();
  const last = o.history.length - 1;
  return (
    <Section title={t('merchant.order.timeline')}>
      <ol className="flex flex-col gap-3">
        {o.history.map((h, i) => (
          <li key={`${h.to}-${h.at}`} aria-current={i === last ? 'step' : undefined} className="flex items-start gap-3">
            <span aria-hidden className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', i === last ? 'bg-brand-600 ring-4 ring-brand-100' : 'bg-ink-300')} />
            <span className="text-body">
              <span className={cn('font-semibold', i === last ? 'text-ink-900' : 'text-ink-800')}>{translateDynamic(t, `status.order.${h.to}`, h.to)}</span>
              <span className="tnum text-ink-600"> · {formatTime(h.at, locale)}</span>
              {h.actorRole ? <span className="text-caption text-ink-500"> · {translateDynamic(t, `role.${h.actorRole}`, h.actorRole)}</span> : null}
              {h.reason ? <span className="block text-caption text-ink-600">{h.reason}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </Section>
  );
}
