'use client';

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';

export type Quote = Schemas['CheckoutQuote'];
export type QuoteGroup = Quote['groups'][number];
export type Checkout = Schemas['Checkout'];
export type CheckoutOrder = Checkout['orders'][number];
export type PaymentMethod = QuoteGroup['paymentMethods'][number];
export type PlaceBody = NonNullable<paths['/api/v1/checkouts']['post']['requestBody']>['content']['application/json'];
export type QuoteBody = NonNullable<paths['/api/v1/checkouts/quote']['post']['requestBody']>['content']['application/json'];
export type PlaceResult = Checkout & { paymentSession?: Schemas['PaymentSession'] | null };

/**
 * Totals, fees, VAT, coupons and issues for the groups as chosen right now (no writes).
 * `cartKey`: what the cart's food costs. When it changes (an offer ended, F42) the total
 * is asked for again at once.
 */
export function useQuote(body: QuoteBody | null, addressKey: string | null, cartKey: string) {
  return useQuery({
    queryKey: ['quote', body, addressKey, cartKey],
    enabled: !!body && body.groups.length > 0,
    queryFn: async () => (await api.POST('/api/v1/checkouts/quote', { body: body! })).data as Quote,
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

/** Bookable times for a scheduled order (next 7 days). */
export function useSlots(restaurantId: string, fulfilment: 'delivery' | 'pickup', enabled: boolean) {
  return useQuery({
    queryKey: ['slots', restaurantId, fulfilment],
    enabled,
    queryFn: async () =>
      (
        await api.GET('/api/v1/cart/restaurants/{restaurantId}/slots', {
          params: { path: { restaurantId }, query: { fulfilment } },
        })
      ).data!.items,
    staleTime: 60_000,
  });
}

export async function placeCheckout(body: PlaceBody, idempotencyKey: string): Promise<PlaceResult> {
  const { data } = await api.POST('/api/v1/checkouts', {
    params: { header: { 'idempotency-key': idempotencyKey } },
    body,
  });
  return data as PlaceResult;
}

/** One checkout (its orders), for the customer or the guest who placed it. */
export function useCheckout(id: string) {
  return useQuery({
    queryKey: ['checkout', id],
    queryFn: async () => (await api.GET('/api/v1/checkouts/{checkoutId}', { params: { path: { checkoutId: id } } })).data as Checkout,
    retry: (count, error) => !('status' in error && (error.status === 404 || error.status === 401)) && count < 2,
  });
}

/**
 * The guest's verified phone. The `rdk_guest` cookie itself is httpOnly, so the page remembers
 * for this tab that it was set; a 401 at checkout clears it and asks for a new code.
 */
const GUEST_KEY = 'rdk.guestPhone';
export const guestPhone = {
  get: () => (typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(GUEST_KEY)),
  set: (phone: string) => sessionStorage.setItem(GUEST_KEY, phone),
  clear: () => sessionStorage.removeItem(GUEST_KEY),
};

/** "12 34 56 78" / "+45 12345678" / "004512345678" → "+4512345678"; other countries keep their +. */
export function normalisePhone(raw: string): string {
  const compact = raw.replace(/[\s-]/g, '');
  if (compact.startsWith('00')) return `+${compact.slice(2)}`;
  if (compact.startsWith('+')) return compact;
  if (/^\d{8}$/.test(compact)) return `+45${compact}`;
  return compact;
}

export const FINAL_STATUSES = new Set([
  'delivered',
  'completed',
  'delivery_failed',
  'rejected',
  'cancelled_by_customer',
  'cancelled_by_restaurant',
  'cancelled_by_admin',
  'expired',
  'payment_expired',
]);

export async function cancelOrder(orderId: string) {
  await api.POST('/api/v1/orders/{orderId}/cancel', { params: { path: { orderId } }, body: {} });
}

/** Puts the order's still-available items back in the cart; returns the new cart. */
export async function reorder(orderId: string) {
  const { data } = await api.POST('/api/v1/orders/{orderId}/reorder', { params: { path: { orderId } } });
  return data as unknown as Schemas['Cart'];
}

/** Order history, one entry per checkout (newest first). */
export function useMyOrders(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['my-orders'],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => (await api.GET('/api/v1/me/orders', { params: { query: { cursor: pageParam } } })).data!,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** One checkout in the order history. */
export type MyCheckout = NonNullable<ReturnType<typeof useMyOrders>['data']>['pages'][number]['items'][number];
