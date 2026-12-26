import type { components, paths } from '@/lib/api/schema';

type RawPaymentStatus = paths['/api/v1/checkouts/{checkoutId}/payment-status']['get']['responses'][200]['content']['application/json'];
/** The generator renders the nullable session as `X & (Record<string, never> | null)`; spell it out. */
export type PaymentStatus = Omit<RawPaymentStatus, 'session'> & { session: components['schemas']['PaymentSession'] | null };

export const ONLINE_METHODS = new Set(['online_card', 'online_mobilepay']);

/** How long the return page keeps asking before it says the confirmation is slow (C09). */
export const PAYMENT_POLL_MS = 2_000;
export const PAYMENT_POLL_LIMIT_MS = 60_000;

export type PaymentOutcome =
  | { kind: 'none' }
  | { kind: 'waiting'; retryUrl: string | null }
  | { kind: 'next'; url: string; restaurant: string }
  | { kind: 'paid' }
  | { kind: 'partial'; paid: number; total: number }
  | { kind: 'expired' }
  | { kind: 'failed'; retryUrl: string | null };

/** What the customer is told after coming back from the payment provider. Only online orders count. */
export function paymentOutcome(status: PaymentStatus | undefined): PaymentOutcome {
  if (!status || status.status === 'not_required') return { kind: 'none' };
  const online = status.orders.filter((o) => ONLINE_METHODS.has(o.paymentMethod));
  const openUrl = status.session && status.session.status === 'open' ? status.session.url : null;
  if (online.length > 0 && online.every((o) => o.orderStatus === 'payment_expired')) return { kind: 'expired' };
  if (status.status === 'awaiting_payment' && status.session?.provider === 'stripe' && openUrl && online.length > 1) {
    const next = online.find((order) => order.paymentStatus === 'pending');
    if (next && online.some((order) => order.paymentStatus !== 'pending')) return { kind: 'next', url: openUrl, restaurant: next.restaurantName };
  }
  switch (status.status) {
    case 'paid':
      return { kind: 'paid' };
    case 'partially_paid':
      return { kind: 'partial', paid: online.filter((o) => o.paymentStatus === 'paid').length, total: online.length };
    case 'failed':
      return { kind: 'failed', retryUrl: openUrl };
    default:
      return { kind: 'waiting', retryUrl: openUrl };
  }
}

/**
 * The method a group pays with: the customer's choice while the quote still allows it, else the
 * quote's first method (the checkout's default).
 */
export function effectiveMethod<M extends string>(chosen: M | undefined, allowed: readonly M[]): M | undefined {
  return chosen && allowed.includes(chosen) ? chosen : allowed[0];
}

/**
 * Choosing an online method for one restaurant: one hosted payment page pays every online order of a
 * checkout, so the API takes one online method per checkout. Other groups paying online with a
 * different method follow the new choice where their restaurant offers it.
 */
export function alignOnlineMethod<M extends string>(
  chosen: Record<string, M | undefined>,
  allowed: Record<string, readonly M[]>,
  id: string,
  method: M,
): Record<string, M | undefined> {
  const next = { ...chosen, [id]: method };
  if (!ONLINE_METHODS.has(method)) return next;
  for (const [other, methods] of Object.entries(allowed)) {
    if (other === id) continue;
    const current = effectiveMethod(chosen[other], methods);
    if (current && ONLINE_METHODS.has(current) && current !== method && methods.includes(method)) next[other] = method;
  }
  return next;
}
