'use client';

import { useEffect } from 'react';
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import type { CheckoutOrder } from '@/lib/customer/checkout';
import { getSocket, joinRoom } from '@/lib/realtime';

type OrderPath = '/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}';
type DetailBody = paths[OrderPath]['get']['responses'][200]['content']['application/json'];

/**
 * A restaurant's order as the merchant sees it. The API types `items` and `address` loosely; they
 * have the same shape as the customer's order lines, so they are typed from there.
 */
export type MerchantOrder = Omit<Schemas['MerchantOrder'], 'items' | 'address'> & {
  items: CheckoutOrder['items'];
  address: CheckoutOrder['address'];
  itemsSubtotalOre?: number;
  deliveryFeeOre?: number;
  serviceFeeOre?: number;
  discountOre?: number;
  createdAt: string;
};
export type MerchantOrderDetail = MerchantOrder & Pick<DetailBody, 'history' | 'transactions' | 'refunds'>;
export type OrderStatus = MerchantOrder['status'];

export type RejectReason = 'too_busy' | 'item_unavailable' | 'closing' | 'outside_area' | 'other';
export type CancelReason = 'item_unavailable' | 'kitchen_problem' | 'customer_request' | 'other';
export const REJECT_REASONS: RejectReason[] = ['too_busy', 'item_unavailable', 'closing', 'outside_area', 'other'];
export const CANCEL_REASONS: CancelReason[] = ['item_unavailable', 'kitchen_problem', 'customer_request', 'other'];

export const FINAL_STATUSES = new Set<OrderStatus>([
  'delivered',
  'completed',
  'rejected',
  'cancelled_by_customer',
  'cancelled_by_restaurant',
  'cancelled_by_admin',
  'expired',
]);

/** D9: an unanswered order expires this long after it became active. */
export const ACCEPT_WINDOW_MS = 8 * 60_000;

// ---- Keys --------------------------------------------------------------------------------------

export const ordersKey = (rid: string) => ['merchant', rid, 'orders'] as const;
const activeKey = (rid: string) => [...ordersKey(rid), 'active'] as const;
const scheduledKey = (rid: string) => [...ordersKey(rid), 'scheduled'] as const;
export const orderKey = (rid: string, oid: string) => [...ordersKey(rid), 'one', oid] as const;
export const restaurantKey = (rid: string) => ['merchant', rid, 'restaurant'] as const;

// ---- Reads -------------------------------------------------------------------------------------

/** Server-side filters of the order list (P03): order number, name or exact phone; fulfilment; payment methods. */
export interface OrderFilters {
  q?: string;
  fulfilment?: 'delivery' | 'pickup';
  payment?: string;
}

async function listOrders(rid: string, query: { status: 'active' | 'scheduled' | 'completed'; from?: string; to?: string; cursor?: string } & OrderFilters) {
  const { data } = await api.GET('/api/v1/merchant/restaurants/{restaurantId}/orders', {
    params: { path: { restaurantId: rid }, query },
  });
  return data as unknown as { items: MerchantOrder[]; nextCursor: string | null };
}

/** Open orders, oldest first (the complete list). Kept fresh by `useRestaurantRoom`. */
export function useActiveOrders(rid: string) {
  return useQuery({ queryKey: activeKey(rid), queryFn: async () => (await listOrders(rid, { status: 'active' })).items });
}

export function useScheduledOrders(rid: string) {
  return useQuery({ queryKey: scheduledKey(rid), queryFn: async () => (await listOrders(rid, { status: 'scheduled' })).items });
}

/** Midnight in Copenhagen at the start of `day` (YYYY-MM-DD), as an ISO instant. */
export function dayStart(day: string): string {
  return copenhagenInstant(day, '00:00');
}

/** A Copenhagen wall-clock time (`day` YYYY-MM-DD, `time` HH:mm) as an ISO instant. */
export function copenhagenInstant(day: string, time: string): string {
  const noon = new Date(`${day}T12:00:00Z`);
  const offset = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Copenhagen', timeZoneName: 'longOffset' })
    .formatToParts(noon)
    .find((p) => p.type === 'timeZoneName')!
    .value.replace('GMT', '');
  return new Date(`${day}T${time}:00${offset || '+00:00'}`).toISOString();
}

/** An instant as Copenhagen wall-clock { day: YYYY-MM-DD, time: HH:mm }. */
export function copenhagenParts(iso: string): { day: string; time: string } {
  const [day, time] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Copenhagen', dateStyle: 'short', timeStyle: 'short' })
    .format(new Date(iso))
    .split(' ');
  return { day: day!, time: time! };
}

export const nextDay = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Finished orders placed on the business days `from`..`to` (inclusive), newest first, 50 per page.
 * Calendar days start at Copenhagen midnight. Refund reports use the 04:00 business cutoff.
 */
export function completedRange(from: string, to: string, period: 'calendar' | 'report') {
  const start = (day: string) => (period === 'report' ? copenhagenInstant(day, String(REPORT_DAY_CUTOFF_HOURS).padStart(2, '0') + ':00') : dayStart(day));
  return { from: start(from), to: start(nextDay(to)) };
}

export function useCompletedOrders(rid: string, from: string, to: string, filters: OrderFilters = {}, period: 'calendar' | 'report' = 'calendar') {
  return useInfiniteQuery({
    queryKey: [...ordersKey(rid), 'completed', from, to, filters, period],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => listOrders(rid, { status: 'completed', ...completedRange(from, to, period), cursor: pageParam, ...filters }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useMerchantOrder(rid: string, oid: string) {
  return useQuery({
    queryKey: orderKey(rid, oid),
    queryFn: async () =>
      (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}', { params: { path: { restaurantId: rid, orderId: oid } } }))
        .data as unknown as MerchantOrderDetail,
  });
}

export type MerchantRestaurant = Json<'/api/v1/merchant/restaurants/{restaurantId}'>;
type Json<P extends keyof paths> = paths[P] extends { get: { responses: { 200: { content: { 'application/json': infer T } } } } } ? T : never;

export function useMerchantRestaurant(rid: string) {
  return useQuery({
    queryKey: restaurantKey(rid),
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}', { params: { path: { restaurantId: rid } } })).data!,
    staleTime: 30_000,
  });
}

export type Driver = {
  userId: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  onShift: boolean;
  shiftStartedAt: string | null;
  activeTasks: number;
};

export function useDrivers(rid: string, enabled: boolean) {
  return useQuery({
    queryKey: ['merchant', rid, 'drivers'],
    enabled,
    queryFn: async () =>
      (
        (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/drivers', { params: { path: { restaurantId: rid } } })).data as unknown as {
          items: Driver[];
        }
      ).items,
    staleTime: 15_000,
  });
}

// ---- Realtime ----------------------------------------------------------------------------------

const ROOM_EVENTS = [
  'order.placed',
  'order.updated',
  'order.escalated',
  'order.released',
  'order.message',
  'delivery.assigned',
  'delivery.updated',
  'delivery.unassigned',
  'delivery.failed',
  'restaurant.paused',
  'restaurant.resumed',
];

/** Refresh everything about the restaurant's orders (and its pause state). */
export function refreshOrders(queryClient: QueryClient, rid: string) {
  void queryClient.invalidateQueries({ queryKey: ordersKey(rid) });
  void queryClient.invalidateQueries({ queryKey: restaurantKey(rid) });
  // Drivers' load and shift cash follow the deliveries (D08–D10).
  void queryClient.invalidateQueries({ queryKey: ['merchant', rid, 'drivers'] });
  void queryClient.invalidateQueries({ queryKey: ['merchant', rid, 'shifts'] });
}

/**
 * Join `restaurant:{rid}` and refetch on every event and every (re)connect, as the API asks.
 * `onPlaced` fires for each new order (the alarm).
 */
export function useRestaurantRoom(rid: string, onPlaced?: (payload: unknown) => void) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const socket = getSocket();
    const leave = joinRoom(`restaurant:${rid}`);
    const refresh = () => refreshOrders(queryClient, rid);
    const placed = (payload: unknown) => onPlaced?.(payload);
    for (const e of ROOM_EVENTS) socket.on(e, refresh);
    socket.on('order.placed', placed);
    socket.on('connect', refresh);
    return () => {
      leave();
      for (const e of ROOM_EVENTS) socket.off(e, refresh);
      socket.off('order.placed', placed);
      socket.off('connect', refresh);
    };
  }, [queryClient, rid, onPlaced]);
}

// ---- Actions -----------------------------------------------------------------------------------

const path = (rid: string, oid: string) => ({ params: { path: { restaurantId: rid, orderId: oid } } });

/** How the restaurant paid the money back (P07); mirrors the backend's REFUND_METHODS. */
export const REFUND_METHODS = ['cash', 'terminal', 'mobilepay', 'bank_transfer', 'other'] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];

export type OrderAction =
  | { kind: 'accept'; prepMinutes: number }
  | { kind: 'reject'; reason: RejectReason; note?: string }
  | { kind: 'status'; to: 'preparing' | 'ready' | 'picked_up'; idChecked?: boolean }
  | { kind: 'cancel'; reason: CancelReason; note?: string }
  | { kind: 'markPaid'; collections: { method: 'cash' | 'terminal'; amountOre: number; terminalRef?: string }[] }
  | { kind: 'assign'; driverUserId: string }
  | { kind: 'unassign' }
  | { kind: 'retry' }
  | { kind: 'close' }
  | { kind: 'refund'; amountOre: number; reason: string; method?: RefundMethod };

/** Run one action on an order; the caller refreshes (and the socket echoes it to other screens). */
export async function runOrderAction(
  rid: string,
  order: Pick<MerchantOrder, 'id' | 'version'>,
  action: OrderAction,
): Promise<{ version?: number } | undefined> {
  const p = path(rid, order.id);
  const version = order.version;
  switch (action.kind) {
    case 'accept':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/accept', { ...p, body: { prepMinutes: action.prepMinutes, version } });
      return;
    case 'reject':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/reject', {
        ...p,
        body: { reason: action.reason, note: action.note || null, version },
      });
      return;
    case 'status':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/status', {
        ...p,
        body: { to: action.to, version, ...(action.idChecked ? { idChecked: true } : {}) },
      });
      return;
    case 'cancel':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/status', {
        ...p,
        body: { to: 'cancelled_by_restaurant', reason: action.reason, note: action.note || null, version },
      });
      return;
    case 'markPaid':
      return (
        await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/mark-paid', {
          ...p,
          body: action.collections.length === 1 ? action.collections[0] : { collections: action.collections },
        })
      ).data as { version?: number } | undefined;
    case 'assign':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/assign', { ...p, body: { driverUserId: action.driverUserId } });
      return;
    case 'unassign':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/unassign', p);
      return;
    case 'retry':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/delivery-retry', { ...p, body: { version } });
      return;
    case 'close':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/delivery-close', { ...p, body: { version } });
      return;
    case 'refund':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/refunds', {
        ...p,
        body: { amountOre: action.amountOre, reason: action.reason, ...(action.method ? { method: action.method } : {}) },
      });
      return;
  }
}

export async function pauseRestaurant(rid: string, minutes: number | null, reason?: string) {
  await api.POST('/api/v1/merchant/restaurants/{restaurantId}/pause', {
    params: { path: { restaurantId: rid } },
    body: minutes ? { minutes, reason } : { reason },
  });
}

export async function resumeRestaurant(rid: string) {
  await api.POST('/api/v1/merchant/restaurants/{restaurantId}/resume', { params: { path: { restaurantId: rid } } });
}

// ---- Derived -----------------------------------------------------------------------------------

/** "Anders H." — first name and initial, for tickets and lists. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts.at(-1)!.charAt(0)}.` : (parts[0] ?? '');
}

export const itemCount = (o: Pick<MerchantOrder, 'items'>) => o.items.reduce((n, i) => n + i.qty, 0);

/** Unpaid and to be paid at the counter (pickup) — handover asks for payment first. */
export const needsCounterPayment = (o: MerchantOrder) => o.fulfilment === 'pickup' && !!o.payment && o.payment.status === 'unpaid';

/** Board column for an open order. */
export type BoardColumn = 'new' | 'inProgress' | 'ready' | 'sent';
export function columnOf(status: OrderStatus): BoardColumn | null {
  switch (status) {
    case 'placed':
      return 'new';
    case 'accepted':
    case 'preparing':
      return 'inProgress';
    case 'ready':
      return 'ready';
    case 'picked_up':
    case 'out_for_delivery':
    case 'delivery_failed':
      return 'sent';
    default:
      return null;
  }
}

/** Business day (Copenhagen) as YYYY-MM-DD, `offset` days from today. */
export function businessDay(offset = 0, now = new Date()): string {
  const d = new Date(now.getTime() + offset * 86_400_000);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Copenhagen' }).format(d);
}

/** Report days end at 04:00 Copenhagen time (backend `DAY_CUTOFF_MINUTES`), so a late shift stays in one day. */
export const REPORT_DAY_CUTOFF_HOURS = 4;

/** The report (business) day, `offset` days from the current one: before 04:00 it is still yesterday. */
export function reportDay(offset = 0, now = new Date()): string {
  return businessDay(offset, new Date(now.getTime() - REPORT_DAY_CUTOFF_HOURS * 3_600_000));
}
