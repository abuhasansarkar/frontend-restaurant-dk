'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ExternalLink, Loader2, MapPin, Navigation, Phone, Receipt, Radio } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { useSession } from '@/lib/auth/session';
import { ReorderButton } from '@/components/customer/reorder-button';
import { cancelOrder, FINAL_STATUSES, useCheckout, type CheckoutOrder } from '@/lib/customer/checkout';
import { customerErrorMessage } from '@/lib/customer/errors';
import { OfferSaving } from '@/components/customer/cart-rail';
import { BeforePrice, OfferBadge } from '@/components/customer/offer';
import { ReportProblem } from '@/components/customer/report-problem';
import { CHAT_OPEN_HOURS, OrderChatButton } from '@/components/order-chat';
import { comboPartsText } from '@/lib/customer/combo';
import { nameOf } from '@/lib/customer/localized';
import { beforeTotalOre } from '@/lib/customer/offers';
import { ONLINE_METHODS, PAYMENT_POLL_LIMIT_MS, PAYMENT_POLL_MS, paymentOutcome, type PaymentStatus } from '@/lib/customer/payment';
import { DeliveryTracking } from '@/components/delivery-tracking';
import { getSocket, joinRoom } from '@/lib/realtime';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMoney, formatPhone, formatTime } from '@/lib/format';
import { translateDynamic } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';

/** The chat stays open for a day after the order ended (F38), so messages may still come in. */
const CHAT_WATCH_MS = (CHAT_OPEN_HOURS + 24) * 3_600_000;
const recent = (createdAt: string, now = Date.now()) => now - new Date(createdAt).getTime() < CHAT_WATCH_MS;

const DELIVERY_STEPS = ['placed', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'delivered'] as const;
const PICKUP_STEPS = ['placed', 'accepted', 'preparing', 'ready', 'picked_up'] as const;

/** C10 — confirmation and live tracking for every order of one checkout. */
export function OrderView() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { checkoutId } = useParams<{ checkoutId: string }>();
  const payment = useSearchParams().get('payment');
  const returned = payment === 'return';
  const checkout = useCheckout(checkoutId);
  const session = useSession();
  const { refetch } = checkout;
  const active = checkout.data?.orders.some((o) => !FINAL_STATUSES.has(o.status)) ?? false;
  const watch = active || (!!checkout.data && recent(checkout.data.createdAt));

  // Live: the server pushes order.updated to the checkout room; refetch on it and on reconnect.
  useEffect(() => {
    if (!watch) return;
    const socket = getSocket();
    const leave = joinRoom(`checkout:${checkoutId}`);
    const onUpdate = () => void refetch({ cancelRefetch: false });
    socket.on('order.updated', onUpdate);
    socket.on('order.message', onUpdate);
    socket.on('connect', onUpdate);
    // Fallback when the socket is down: poll every 30 s.
    const timer = window.setInterval(() => {
      if (!socket.connected) void refetch();
    }, 30_000);
    return () => {
      leave();
      socket.off('order.updated', onUpdate);
      socket.off('order.message', onUpdate);
      socket.off('connect', onUpdate);
      window.clearInterval(timer);
    };
  }, [watch, checkoutId, refetch]);

  if (checkout.isPending) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-72 rounded-lg" />
      </div>
    );
  }
  if (checkout.isError) {
    const missing = isApiError(checkout.error) && (checkout.error.status === 404 || checkout.error.status === 401);
    // Paid from the mobile app: this browser is not signed in, so it only shows the way back.
    if (missing && payment) {
      return (
        <EmptyState
          variant="page"
          icon={<Receipt />}
          title={t('customer.order.appTitle')}
          body={t('customer.order.appBody')}
          action={
            <div className="flex flex-col items-center gap-3">
              <Button asChild size="lg">
                <a href={`restaurantdk://tracking?id=${encodeURIComponent(checkoutId)}`}>{t('customer.order.openApp')}</a>
              </Button>
              {session.data ? null : (
                <Link
                  href={href(`/login?next=${encodeURIComponent(`/orders/${checkoutId}`)}`)}
                  className="text-caption font-semibold text-brand-800 hover:underline"
                >
                  {t('customer.order.signIn')}
                </Link>
              )}
            </div>
          }
        />
      );
    }
    return missing ? (
      <EmptyState
        variant="page"
        icon={<Receipt />}
        title={t('customer.order.notFoundTitle')}
        body={t('customer.order.notFoundBody')}
        action={
          session.data ? undefined : (
            <Button asChild>
              <Link href={href(`/login?next=${encodeURIComponent(`/orders/${checkoutId}`)}`)}>{t('customer.order.signIn')}</Link>
            </Button>
          )
        }
      />
    ) : (
      <ErrorState variant="page" error={checkout.error} onRetry={() => checkout.refetch()} />
    );
  }

  const c = checkout.data;
  const firstName = c.contact.name.split(' ')[0];
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-h1 font-bold text-ink-900">{firstName ? t('customer.order.thanks', { name: firstName }) : t('customer.order.thanksAnon')}</h1>
        <p className="text-body text-ink-600">{t('customer.order.meta', { date: formatDateTime(c.createdAt, locale), count: c.orders.length })}</p>
        {active ? (
          <p className="inline-flex items-center gap-1.5 text-caption font-semibold text-success-ink">
            <Radio aria-hidden className="size-4" />
            {t('customer.order.live')}
          </p>
        ) : null}
      </header>
      {returned || c.orders.some((o) => o.payment && ONLINE_METHODS.has(o.payment.method)) ? (
        <PaymentResult checkoutId={c.id} returned={returned} onSettled={refetch} />
      ) : null}
      {c.orders.map((order) => (
        <OrderCard key={order.id} order={order} checkoutId={c.id} onChanged={() => void checkout.refetch()} signedIn={!!session.data} />
      ))}
      {!session.data && !session.isPending ? (
        <Alert
          tone="info"
          action={
            <Button asChild size="sm" variant="outline">
              <Link href={href('/register')}>{t('customer.order.createAccountAction')}</Link>
            </Button>
          }
        >
          {t('customer.order.createAccount')}
        </Alert>
      ) : null}
    </div>
  );
}

/** C09: the outcome of an online payment, after the provider sends the customer back. */
function PaymentResult({ checkoutId, returned, onSettled }: { checkoutId: string; returned: boolean; onSettled: () => void }) {
  const t = useT();
  const [startedAt] = useState(() => Date.now());
  const [slow, setSlow] = useState(false);
  const status = useQuery({
    queryKey: ['checkout', checkoutId, 'payment-status'],
    queryFn: async () => (await api.GET('/api/v1/checkouts/{checkoutId}/payment-status', { params: { path: { checkoutId } } })).data as PaymentStatus,
    // Ask every 2 s until the provider confirms, for at most a minute; the checkout room covers the rest.
    refetchInterval: (query) => (query.state.data?.status === 'awaiting_payment' && Date.now() - startedAt < PAYMENT_POLL_LIMIT_MS ? PAYMENT_POLL_MS : false),
  });
  const outcome = paymentOutcome(status.data);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), PAYMENT_POLL_LIMIT_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // Once the payment settles, the orders' own state has moved too.
  const settled = status.data?.status;
  useEffect(() => {
    if (settled && settled !== 'awaiting_payment') onSettled();
  }, [settled, onSettled]);

  const retry = (url: string | null, label: string) =>
    url ? (
      <Button asChild size="sm" variant="outline">
        <a href={url}>
          <ExternalLink aria-hidden className="size-4" />
          {label}
        </a>
      </Button>
    ) : undefined;

  switch (outcome.kind) {
    case 'none':
      return null;
    case 'paid':
      return (
        <Alert tone="success" title={t('customer.payment.paidTitle')}>
          {t('customer.payment.paidBody')}
        </Alert>
      );
    case 'partial':
      return (
        <Alert tone="warning" title={t('customer.payment.partialTitle', { paid: outcome.paid, total: outcome.total })}>
          {t('customer.payment.partialBody')}
        </Alert>
      );
    case 'expired':
      return (
        <Alert tone="danger" title={t('customer.payment.expiredTitle')}>
          {t('customer.payment.expiredBody')}
        </Alert>
      );
    case 'failed':
      return (
        <Alert tone="danger" title={t('customer.payment.failedTitle')} action={retry(outcome.retryUrl, t('customer.payment.retry'))}>
          {outcome.retryUrl ? t('customer.payment.failedBody') : t('customer.payment.failedClosed')}
        </Alert>
      );
    case 'next':
      return (
        <Alert tone="info" title={t('customer.payment.nextTitle', { restaurant: outcome.restaurant })} action={retry(outcome.url, t('customer.payment.open'))}>
          {t('customer.payment.nextBody')}
        </Alert>
      );
    case 'waiting':
      // Placed but not paid yet (the provider was not reachable at checkout, or the page was left): pay now.
      if (!returned && outcome.retryUrl)
        return (
          <Alert tone="warning" title={t('customer.payment.unpaidTitle')} action={retry(outcome.retryUrl, t('customer.payment.open'))}>
            {t('customer.payment.unpaidBody')}
          </Alert>
        );
      return slow ? (
        <Alert tone="info" title={t('customer.payment.slowTitle')} action={retry(outcome.retryUrl, t('customer.payment.open'))}>
          {t('customer.payment.slowBody')}
        </Alert>
      ) : (
        <div role="status" className="flex items-center gap-3 rounded-md border border-border-subtle bg-surface p-4 text-body text-ink-900">
          <Loader2 aria-hidden className="size-5 shrink-0 animate-spin motion-reduce:animate-none" />
          {t('customer.payment.waiting')}
        </div>
      );
  }
}

function Stepper({ order }: { order: CheckoutOrder }) {
  const t = useT();
  const steps = order.fulfilment === 'delivery' ? DELIVERY_STEPS : PICKUP_STEPS;
  // "completed" closes either flow; treat it as the last step.
  const status = order.status === 'completed' ? steps[steps.length - 1] : order.status;
  const current = (steps as readonly string[]).indexOf(status);
  return (
    <div>
      <ol aria-label={t('customer.order.progress')} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((step, i) => {
          const done = i < current || (i === current && i === steps.length - 1);
          const now = i === current && !done;
          return (
            <li key={step} aria-current={now ? 'step' : undefined} className="flex flex-col gap-1.5">
              <span className={cn('h-1.5 rounded-full', i <= current ? 'bg-brand-600' : 'bg-surface-sunken', now && 'motion-safe:animate-pulse')} />
              {/* Six names do not fit next to each other on a phone: there only the current one shows, below. */}
              <span
                className={cn(
                  'flex items-center gap-1 text-[0.75rem] leading-tight max-sm:sr-only',
                  i <= current ? 'font-semibold text-ink-900' : 'text-ink-500',
                )}
              >
                {done ? <Check aria-hidden className="size-3.5 shrink-0" /> : null}
                {t(`customer.order.step.${step}`)}
              </span>
            </li>
          );
        })}
      </ol>
      {current >= 0 ? (
        <p aria-hidden className="mt-1.5 text-caption font-semibold text-ink-900 sm:hidden">
          {t(`customer.order.step.${steps[current]!}`)}
        </p>
      ) : null}
    </div>
  );
}

/** F34: what the restaurant took off, lowered or replaced, and what the customer gets back. */
function OrderChanges({ order: o }: { order: CheckoutOrder }) {
  const t = useT();
  const locale = useLocale();
  if (!o.changes.length) return null;
  const online = !!o.payment && ONLINE_METHODS.has(o.payment.method);
  return (
    <Alert tone="warning" title={t('customer.order.changes.title')}>
      <ul className="flex flex-col gap-1">
        {o.changes.flatMap((c) =>
          c.lines.map((line, i) => (
            <li key={`${c.id}-${i}`}>
              {line.kind === 'replaced' && line.replacement
                ? t('customer.order.changes.replaced', { item: nameOf(locale, line), by: nameOf(locale, line.replacement) })
                : line.kind === 'removed'
                  ? t('customer.order.changes.removed', { item: nameOf(locale, line) })
                  : t('customer.order.changes.reduced', { item: nameOf(locale, line), from: line.qtyBefore, to: line.qtyAfter })}
            </li>
          )),
        )}
      </ul>
      {(() => {
        const ore = o.changes.reduce((sum, c) => sum + (online ? c.refundOre : c.amountOre), 0);
        if (!ore) return null;
        const amount = formatMoney(ore, locale);
        return <p className="mt-1 font-semibold">{online ? t('customer.order.changes.refund', { amount }) : t('customer.order.changes.lower', { amount })}</p>;
      })()}
    </Alert>
  );
}

export function OrderCard({
  order: o,
  checkoutId,
  onChanged,
  signedIn,
}: {
  order: CheckoutOrder;
  checkoutId: string;
  onChanged: () => void;
  signedIn: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState<'cancel' | null>(null);
  const ended = FINAL_STATUSES.has(o.status);
  const failed = ended && !['delivered', 'completed'].includes(o.status);
  const count = o.items.reduce((n, i) => n + i.qty, 0);
  const etaFrom = o.etaMin != null ? new Date(new Date(o.createdAt).getTime() + o.etaMin * 60_000) : null;
  const etaTo = o.etaMax != null ? new Date(new Date(o.createdAt).getTime() + o.etaMax * 60_000) : null;
  const restaurantAddress = o.restaurant.address.street
    ? `${o.restaurant.address.street}, ${o.restaurant.address.postcode ?? ''} ${o.restaurant.address.city ?? ''}`.trim()
    : null;

  async function doCancel() {
    setBusy('cancel');
    try {
      await cancelOrder(o.id);
      toast.success({ title: t('customer.order.cancelled') });
      setConfirmCancel(false);
      onChanged();
    } catch (err) {
      toast.error({ title: customerErrorMessage(t, err) });
      onChanged();
    } finally {
      setBusy(null);
    }
  }

  return (
    <article aria-labelledby={`order-${o.id}`} className="flex flex-col gap-5 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`order-${o.id}`} className="text-h3 font-bold text-ink-900">
            {o.restaurant.name}
          </h2>
          <p className="tnum text-caption text-ink-600">{t('customer.order.orderNo', { no: o.orderNumber })}</p>
        </div>
        <StatusChip domain="order" value={o.status} live={!ended} />
      </header>

      {failed ? (
        <Alert tone={o.status === 'cancelled_by_customer' ? 'info' : 'warning'}>
          {t('customer.order.ended', { status: translateDynamic(t, `status.order.${o.status}`, o.status) })}
        </Alert>
      ) : (
        <>
          <Stepper order={o} />
          {['picked_up', 'out_for_delivery'].includes(o.status) && o.fulfilment === 'delivery' ? <DeliveryTracking orderId={o.id} /> : null}
          {!ended ? (
            <p className="tnum text-h3 font-semibold text-ink-900" aria-live="polite">
              {o.scheduledFor
                ? t('customer.order.scheduledFor', { time: formatDateTime(o.scheduledFor, locale) })
                : etaFrom && etaTo
                  ? t('customer.order.expectedAt', { from: formatTime(etaFrom, locale), to: formatTime(etaTo, locale).replace(/^kl\. /, '') })
                  : null}
            </p>
          ) : null}
        </>
      )}

      {o.deliveryPin && !ended && o.status !== 'awaiting_payment' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-brand-600/40 bg-brand-50 p-4">
          <div className="min-w-48 flex-1">
            <p className="text-body font-semibold text-ink-900">{t('customer.order.pinTitle')}</p>
            <p className="text-caption text-ink-700">{t('customer.order.pinBody')}</p>
          </div>
          <p className="tnum text-h1 font-bold tracking-[0.3em] text-ink-900">{o.deliveryPin}</p>
        </div>
      ) : null}
      {o.minAge && !ended ? <Alert tone="info">{t('customer.age.idNeeded', { age: o.minAge })}</Alert> : null}
      <OrderChanges order={o} />

      <p className="flex items-start gap-2 text-body text-ink-800">
        <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-ink-500" />
        {o.fulfilment === 'delivery' && o.address
          ? t('customer.order.deliverTo', {
              address: `${o.address.street} ${o.address.houseNo}${o.address.floor ? `, ${o.address.floor}.` : ''}${o.address.door ? ` ${o.address.door}` : ''}, ${o.address.postcode} ${o.address.city}`,
            })
          : restaurantAddress
            ? t('customer.order.pickupFrom', { address: restaurantAddress })
            : null}
      </p>

      <details className="group rounded-md border border-border-subtle">
        <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-body font-semibold text-ink-900">
          {t('customer.order.items', { count })}
          <span className="tnum">{formatMoney(o.totalOre, locale)}</span>
        </summary>
        <ul className="flex flex-col divide-y divide-border-subtle border-t border-border-subtle px-4">
          {o.items.map((item) => (
            <li key={item.id} className="tnum flex justify-between gap-3 py-2 text-body">
              <span>
                {item.qty} × {nameOf(locale, item)}
                {item.forName ? (
                  <span className="block text-caption font-semibold text-brand-800">{t('customer.group.for', { name: item.forName })}</span>
                ) : null}
                {item.variant || item.options.length || item.combo ? (
                  <span className="block text-caption text-ink-600">
                    {[item.variant ? nameOf(locale, item.variant) : null, ...item.options.map((op) => nameOf(locale, op)), comboPartsText(locale, item.combo)]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                ) : null}
                {item.offer ? <OfferBadge offer={item.offer} className="mt-0.5 flex w-fit" /> : null}
              </span>
              <span className="shrink-0 text-right">
                {formatMoney(item.lineTotalOre, locale)}
                {beforeTotalOre(item) ? <BeforePrice ore={beforeTotalOre(item)!} className="block text-caption" /> : null}
              </span>
            </li>
          ))}
        </ul>
        <dl className="tnum flex flex-col gap-1 border-t border-border-subtle px-4 py-3 text-caption text-ink-800">
          <div className="flex justify-between">
            <dt>{t('customer.cart.subtotal')}</dt>
            <dd>{formatMoney(o.itemsSubtotalOre, locale)}</dd>
          </div>
          {o.fulfilment === 'delivery' ? (
            <div className="flex justify-between">
              <dt>{t('customer.cart.deliveryFee')}</dt>
              <dd>{formatMoney(o.deliveryFeeOre, locale)}</dd>
            </div>
          ) : null}
          {o.serviceFeeOre ? (
            <div className="flex justify-between">
              <dt>{t('customer.checkout.serviceFee')}</dt>
              <dd>{formatMoney(o.serviceFeeOre, locale)}</dd>
            </div>
          ) : null}
          {o.discountOre ? (
            <div className="flex justify-between">
              <dt>{t('customer.checkout.discount')}</dt>
              <dd>−{formatMoney(o.discountOre, locale)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between text-body font-bold text-ink-900">
            <dt>{t('customer.cart.total')}</dt>
            <dd>{formatMoney(o.totalOre, locale)}</dd>
          </div>
          <OfferSaving lines={o.items} past />
        </dl>
      </details>

      {o.payment ? (
        <p className="flex flex-wrap items-center gap-2 text-body text-ink-800">
          <span className="font-semibold">{t(`method.${o.payment.method}`)}</span>
          <StatusChip domain="payment" value={o.payment.status} />
          {['unpaid', 'pending'].includes(o.payment.status) && o.payment.amountDueOre > 0 ? (
            <span>· {t('customer.order.amountDue', { amount: formatMoney(o.payment.amountDueOre, locale) })}</span>
          ) : o.payment.status === 'paid' && o.payment.method.startsWith('online_') && o.payment.amountPaidOre > 0 ? (
            <span className="text-success-ink">· {t('customer.order.paidOnline')}</span>
          ) : null}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {!['awaiting_payment', 'payment_expired'].includes(o.status) && (!ended || recent(o.createdAt) || (o.unreadMessages ?? 0) > 0) ? (
          <OrderChatButton orderId={o.id} title={o.restaurant.name} unread={o.unreadMessages ?? 0} onRead={onChanged} />
        ) : null}
        {o.restaurant.phone ? (
          <Button asChild variant="outline">
            <a href={`tel:${o.restaurant.phone}`}>
              <Phone aria-hidden />
              {t('customer.order.callRestaurant')}
              <span className="sr-only">{formatPhone(o.restaurant.phone)}</span>
            </a>
          </Button>
        ) : null}
        {o.fulfilment === 'pickup' && restaurantAddress ? (
          <Button asChild variant="outline">
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(restaurantAddress)}`} target="_blank" rel="noreferrer">
              <Navigation aria-hidden />
              {t('customer.order.directions')}
            </a>
          </Button>
        ) : null}
        {o.status === 'placed' ? (
          <Button variant="ghost" className="text-danger-ink" onClick={() => setConfirmCancel(true)}>
            {t('customer.order.cancel')}
          </Button>
        ) : null}
        {signedIn && ['delivered', 'completed', 'picked_up'].includes(o.status) ? (
          <Button asChild variant="outline">
            <Link href={href(`/account/orders/${checkoutId}/review/${o.id}`)}>{t('customer.order.review')}</Link>
          </Button>
        ) : null}
        {ended && signedIn ? <ReorderButton orderId={o.id} restaurant={o.restaurant.name} variant="secondary" /> : null}
      </div>

      {o.status !== 'placed' ? <ReportProblem orderId={o.id} orderNumber={o.orderNumber} createdAt={o.createdAt} restaurantPhone={o.restaurant.phone} /> : null}

      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent
          title={t('customer.order.cancelTitle', { no: o.orderNumber })}
          size="sm"
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('customer.order.keep')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy === 'cancel'} onClick={doCancel}>
                {t('customer.order.cancel')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('customer.order.cancelBody')}</p>
        </DialogContent>
      </Dialog>
    </article>
  );
}
