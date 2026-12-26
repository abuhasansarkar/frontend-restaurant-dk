import { describe, expect, it } from 'vitest';
import { alignOnlineMethod, effectiveMethod, paymentOutcome, type PaymentStatus } from './payment';

type Row = PaymentStatus['orders'][number];
const row = (over: Partial<Row>): Row => ({
  orderId: 'o1',
  orderNumber: 'A-1',
  restaurantName: 'Demo',
  orderStatus: 'placed',
  paymentMethod: 'online_card',
  paymentStatus: 'paid',
  amountOre: 10_000,
  ...over,
});
const session = (status: 'open' | 'completed' | 'expired' | 'failed', url: string | null = 'https://psp.test/pay') =>
  ({ provider: 'sandbox', sessionId: 's1', method: 'card', status, url, expiresAt: '2099-01-01T00:00:00Z' }) as PaymentStatus['session'];
const status = (s: PaymentStatus['status'], orders: Row[], sess: PaymentStatus['session'] = null): PaymentStatus => ({
  checkoutId: 'c1',
  status: s,
  session: sess,
  orders,
});

describe('payment outcome (C09)', () => {
  it('shows nothing without an online payment', () => {
    expect(paymentOutcome(undefined)).toEqual({ kind: 'none' });
    expect(paymentOutcome(status('not_required', [row({ paymentMethod: 'pay_on_delivery', paymentStatus: 'unpaid' })]))).toEqual({ kind: 'none' });
  });

  it('waits while the provider has not confirmed, offering the open payment page', () => {
    const s = status('awaiting_payment', [row({ orderStatus: 'awaiting_payment', paymentStatus: 'pending' })], session('open'));
    expect(paymentOutcome(s)).toEqual({ kind: 'waiting', retryUrl: 'https://psp.test/pay' });
  });

  it('offers the next Stripe page only when another restaurant has finished', () => {
    const next = row({ restaurantName: 'Second', orderStatus: 'awaiting_payment', paymentStatus: 'pending' });
    const page = { ...session('open')!, provider: 'stripe' };
    expect(paymentOutcome(status('awaiting_payment', [row({}), next], page))).toEqual({ kind: 'next', url: page.url, restaurant: 'Second' });
    expect(paymentOutcome(status('awaiting_payment', [next, next], page)).kind).toBe('waiting');
  });

  it('is paid, or counts the paid online orders when only some are', () => {
    expect(paymentOutcome(status('paid', [row({})]))).toEqual({ kind: 'paid' });
    const partial = status('partially_paid', [
      row({}),
      row({ orderId: 'o2', paymentStatus: 'failed', orderStatus: 'awaiting_payment' }),
      row({ orderId: 'o3', paymentMethod: 'pay_on_delivery', paymentStatus: 'unpaid' }),
    ]);
    expect(paymentOutcome(partial)).toEqual({ kind: 'partial', paid: 1, total: 2 });
  });

  it('offers a retry on failure only while the session is open', () => {
    const orders = [row({ orderStatus: 'awaiting_payment', paymentStatus: 'failed' })];
    expect(paymentOutcome(status('failed', orders, session('open')))).toEqual({ kind: 'failed', retryUrl: 'https://psp.test/pay' });
    expect(paymentOutcome(status('failed', orders, session('failed', null)))).toEqual({ kind: 'failed', retryUrl: null });
  });

  it('is expired once every online order ran out of time', () => {
    const s = status('failed', [row({ orderStatus: 'payment_expired', paymentStatus: 'cancelled' })], session('expired', null));
    expect(paymentOutcome(s)).toEqual({ kind: 'expired' });
  });
});

describe('one online method per checkout', () => {
  type M = 'pay_on_delivery' | 'pay_at_pickup' | 'online_card' | 'online_mobilepay';
  const allowed: Record<string, readonly M[]> = {
    a: ['pay_on_delivery', 'online_card', 'online_mobilepay'],
    b: ['pay_on_delivery', 'online_card', 'online_mobilepay'],
    c: ['pay_at_pickup', 'online_card'],
  };

  it('moves other online groups to the new online method where offered', () => {
    const next = alignOnlineMethod<M>({ a: 'online_card', b: 'online_card', c: 'online_card' }, allowed, 'a', 'online_mobilepay');
    // c doesn't take MobilePay: it keeps the card, and the API's answer explains the rest.
    expect(next).toEqual({ a: 'online_mobilepay', b: 'online_mobilepay', c: 'online_card' });
  });

  it('leaves groups paying on delivery or at pickup alone', () => {
    const next = alignOnlineMethod<M>({ a: undefined, b: 'pay_on_delivery' }, allowed, 'a', 'online_card');
    expect(next).toEqual({ a: 'online_card', b: 'pay_on_delivery' });
  });

  it('changes only the chosen group for a non-online method', () => {
    const next = alignOnlineMethod<M>({ a: 'online_card', b: 'online_card' }, allowed, 'a', 'pay_on_delivery');
    expect(next).toEqual({ a: 'pay_on_delivery', b: 'online_card' });
  });

  it('uses the default method when nothing valid is chosen', () => {
    expect(effectiveMethod<M>(undefined, allowed.c!)).toBe('pay_at_pickup');
    expect(effectiveMethod<M>('pay_on_delivery', allowed.c!)).toBe('pay_at_pickup');
    expect(effectiveMethod<M>('online_card', allowed.c!)).toBe('online_card');
  });
});
