'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import type { Driver, MerchantOrder } from './orders';

const base = '/api/v1/merchant/restaurants/{restaurantId}' as const;
type ShiftDetailBody = paths[`${typeof base}/shifts/{shiftId}`]['get']['responses'][200]['content']['application/json'];

export type ShiftCash = Schemas['ShiftCash'];
export type ShiftDetail = ShiftDetailBody;
export type ShiftTransaction = ShiftDetailBody['transactions'][number];
export type ShiftFilter = 'all' | 'open' | 'to_reconcile' | 'reconciled';
export const SHIFT_FILTERS: ShiftFilter[] = ['all', 'open', 'to_reconcile', 'reconciled'];

/** Backend config/payments.ts (CASH_ROUNDING_TOLERANCE_ORE): a difference within ±25 øre is rounding (no note needed). */
export const CASH_TOLERANCE_ORE = 25;
/** Backend validators: adjustment reason 3–300 characters, reconcile note ≤ 300. */
export const ADJUST_REASON = { min: 3, max: 300 } as const;
export const NOTE_MAX = 300;

export const shiftsKey = (rid: string) => ['merchant', rid, 'shifts'] as const;
export const driversKey = (rid: string) => ['merchant', rid, 'drivers'] as const;

/** `open` and `to_reconcile` cover every day; `all` and `reconciled` the given Copenhagen date. */
export function useShifts(rid: string, status: ShiftFilter, date: string, enabled = true) {
  return useQuery({
    queryKey: [...shiftsKey(rid), status, status === 'open' || status === 'to_reconcile' ? null : date],
    enabled,
    staleTime: 15_000,
    queryFn: async () =>
      (
        await api.GET(`${base}/shifts`, {
          params: { path: { restaurantId: rid }, query: { status, ...(status === 'all' || status === 'reconciled' ? { date } : {}) } },
        })
      ).data!.items,
  });
}

export function useShift(rid: string, shiftId: string | null) {
  return useQuery({
    queryKey: [...shiftsKey(rid), 'one', shiftId],
    enabled: !!shiftId,
    queryFn: async () => (await api.GET(`${base}/shifts/{shiftId}`, { params: { path: { restaurantId: rid, shiftId: shiftId! } } })).data!,
  });
}

export async function reconcileShift(rid: string, shiftId: string, handedInCashOre: number, note: string) {
  return (
    await api.POST(`${base}/shifts/{shiftId}/reconcile`, {
      params: { path: { restaurantId: rid, shiftId } },
      body: { handedInCashOre, ...(note ? { note } : {}) },
    })
  ).data!;
}

export async function adjustShift(rid: string, shiftId: string, amountOre: number, reason: string) {
  return (await api.POST(`${base}/shifts/{shiftId}/adjustments`, { params: { path: { restaurantId: rid, shiftId } }, body: { amountOre, reason } })).data!;
}

/** The list's status: an ended shift waits for reconciliation. */
export type ShiftState = 'open' | 'to_reconcile' | 'reconciled';
export const shiftState = (s: Pick<ShiftCash, 'status'>): ShiftState => (s.status === 'ended' ? 'to_reconcile' : s.status);

/** success at 0, warning within the rounding tolerance, danger beyond. */
export function differenceTone(diffOre: number | null): 'success' | 'warning' | 'danger' | 'neutral' {
  if (diffOre === null) return 'neutral';
  if (diffOre === 0) return 'success';
  return Math.abs(diffOre) <= CASH_TOLERANCE_ORE ? 'warning' : 'danger';
}
export const needsNote = (diffOre: number) => Math.abs(diffOre) > CASH_TOLERANCE_ORE;

export const driverName = (d: Pick<Driver, 'firstName' | 'lastName'>) => [d.firstName, d.lastName].filter(Boolean).join(' ');

/** On shift first, then the fewest active tasks, then name (D08 assign sheet). */
export function sortDrivers<T extends Pick<Driver, 'onShift' | 'activeTasks' | 'firstName' | 'lastName'>>(drivers: T[]): T[] {
  return [...drivers].sort(
    (a, b) => Number(b.onShift) - Number(a.onShift) || a.activeTasks - b.activeTasks || driverName(a).localeCompare(driverName(b), 'da'),
  );
}

// ---- Dispatch groups (D08) ----------------------------------------------------------------------

export type DispatchGroup = 'unassigned' | 'active' | 'failed';
export const DISPATCH_GROUPS: DispatchGroup[] = ['unassigned', 'active', 'failed'];
const ASSIGNABLE = new Set<MerchantOrder['status']>(['accepted', 'preparing', 'ready']);
const LIVE_ASSIGNMENT = new Set(['assigned', 'accepted', 'picked_up', 'out_for_delivery']);

/** The order's live assignment (not a failed, finished or withdrawn one). */
export const liveAssignment = (o: MerchantOrder) => (o.delivery && LIVE_ASSIGNMENT.has(o.delivery.status) ? o.delivery : null);
export const isAssignable = (o: MerchantOrder) => o.fulfilment === 'delivery' && ASSIGNABLE.has(o.status);
/** Re-assigning works until the driver leaves with the food. */
export const canReassign = (o: MerchantOrder) => isAssignable(o) && ['assigned', 'accepted'].includes(liveAssignment(o)?.status ?? '');

/** Which group a delivery order is in; null for orders the board does not show (new, pickup, closed). */
export function dispatchGroup(o: MerchantOrder): DispatchGroup | null {
  if (o.fulfilment !== 'delivery') return null;
  if (o.status === 'delivery_failed') return 'failed';
  if (ASSIGNABLE.has(o.status) && !liveAssignment(o)) return 'unassigned';
  if (liveAssignment(o) || o.status === 'picked_up' || o.status === 'out_for_delivery') return 'active';
  return null;
}
