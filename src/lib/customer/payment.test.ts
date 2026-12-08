import { describe, expect, it } from 'vitest';
import { paymentOutcome, type PaymentStatus } from './payment';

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
