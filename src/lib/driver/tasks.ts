'use client';

import { useEffect } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import { getSocket } from '@/lib/realtime';
import { sendOrQueue, type QueuedKind, type SendResult } from './outbox';

export type Task = Schemas['DeliveryTask'];
export type Shift = Schemas['DriverShift'];
export type TaskStatus = Task['status'];
export type FailReason = NonNullable<Task['failReason']>;

/** Backend config/delivery.ts + payments.ts. */
export const FAIL_REASONS: FailReason[] = ['no_answer', 'wrong_address', 'refused', 'age_not_verified', 'unsafe', 'other'];
export const PIN_LENGTH = 4;
/** Ways to hand over without the customer's code (F33). */
export const HANDOVERS = ['left_at_door', 'handed_to_other', 'customer_no_pin'] as const;
export type Handover = (typeof HANDOVERS)[number];
export const FAIL_NOTE_MAX = 300;
export const TERMINAL_REF_MAX = 64;
export const MAX_PARTS = 4;
export const CASH_TOLERANCE_ORE = 25;

const root = ['driver'] as const;
export const tasksKey = [...root, 'tasks'] as const;
export const shiftsKey = [...root, 'shifts'] as const;
const taskKey = (id: string) => [...tasksKey, 'one', id] as const;

export type TaskAddress = {
  street?: string;
  houseNo?: string;
  floor?: string | null;
  door?: string | null;
  postcode?: string;
  city?: string;
  instructions?: string | null;
};
export const addressOf = (t: Pick<Task, 'address'>) => (t.address ?? null) as TaskAddress | null;

// ---- Reads -------------------------------------------------------------------------------------

/** Order on the list: on the way → picked up → accepted → new, then by ready time. */
const RANK: Record<TaskStatus, number> = { out_for_delivery: 0, picked_up: 1, accepted: 2, assigned: 3, failed: 4, delivered: 5, unassigned: 6 };
const readyAt = (t: Task) => t.order.estimatedReadyAt ?? t.order.scheduledFor ?? t.assignedAt;
export const sortTasks = (tasks: Task[]) => [...tasks].sort((a, b) => RANK[a.status] - RANK[b.status] || readyAt(a).localeCompare(readyAt(b)));

export function useActiveTasks() {
  return useQuery({
    queryKey: [...tasksKey, 'active'],
    queryFn: async () => sortTasks((await api.GET('/api/v1/delivery/tasks', { params: { query: { status: 'active' } } })).data!.items),
  });
}

export function useHistory() {
  return useInfiniteQuery({
    queryKey: [...tasksKey, 'history'],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      (await api.GET('/api/v1/delivery/tasks', { params: { query: { status: 'history', ...(pageParam ? { before: pageParam } : {}) } } })).data!,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
}

export function useTask(id: string) {
  return useQuery({
    queryKey: taskKey(id),
    queryFn: async () => (await api.GET('/api/v1/delivery/tasks/{taskId}', { params: { path: { taskId: id } } })).data!,
  });
}

export function useCurrentShifts() {
  return useQuery({
    queryKey: shiftsKey,
    queryFn: async () => (await api.GET('/api/v1/delivery/shifts/current')).data!.items,
  });
}

// ---- Realtime ----------------------------------------------------------------------------------

export function refreshDriver(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: root });
}

/**
 * The socket joins the driver's own room by itself (`user:{id}`). Refetch on every event and
 * reconnect; `onUnassigned` gets the payload (`assignmentId`, `orderId`) of a task taken away.
 */
export function useDriverRoom(onUnassigned?: (payload: unknown) => void) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const socket = getSocket();
    const refresh = () => refreshDriver(queryClient);
    // Before the refetch, so the caller can still name the task from the cache.
    const unassigned = (payload: unknown) => {
      onUnassigned?.(payload);
      refresh();
    };
    socket.on('delivery.assigned', refresh);
    socket.on('delivery.updated', refresh);
    socket.on('delivery.unassigned', unassigned);
    socket.on('connect', refresh);
    return () => {
      socket.off('delivery.assigned', refresh);
      socket.off('delivery.updated', refresh);
      socket.off('delivery.unassigned', unassigned);
      socket.off('connect', refresh);
    };
  }, [queryClient, onUnassigned]);
}

// ---- Actions -----------------------------------------------------------------------------------

export type Step = 'accept' | 'picked-up' | 'out-for-delivery';

/** The next step button for a status (complete and fail have their own pages). */
export function nextStep(t: Pick<Task, 'status'>): Step | 'complete' | null {
  switch (t.status) {
    case 'assigned':
      return 'accept';
    case 'accepted':
      return 'picked-up';
    case 'picked_up':
      return 'out-for-delivery';
    case 'out_for_delivery':
      return 'complete';
    default:
      return null;
  }
}

/** Picking up needs the kitchen to have marked the order ready (F16). */
export const waitsForKitchen = (t: Task) => t.status === 'accepted' && t.order.status !== 'ready';

type TaskRef = Pick<Task, 'id' | 'version'> & { order: Pick<Task['order'], 'orderNumber'> };

/**
 * Task actions go through the offline outbox (outbox.ts): each carries an idempotency key, is sent
 * at once when possible and queued when the network is down. `{ queued: true }` means "saved,
 * will be sent when online".
 */
const action = (t: TaskRef, kind: QueuedKind, body: Record<string, unknown>) =>
  sendOrQueue({ taskId: t.id, orderNumber: t.order.orderNumber, kind, body: { ...body, version: t.version } });

export function runStep(t: TaskRef, step: Step): Promise<SendResult> {
  return action(t, step, {});
}

export type Collection = { method: 'cash' | 'terminal'; amountOre: number; terminalRef?: string };

/** F33/F37: the customer's code or the reason there is none, and the ID check of a 16+/18+ order. */
export type HandoverProof = { pin?: string; handover?: Handover; idChecked?: boolean };

export function completeTask(t: TaskRef, payment: { prepaid: true } | { parts: Collection[] }, proof: HandoverProof = {}): Promise<SendResult> {
  const body =
    'prepaid' in payment
      ? { method: 'prepaid' as const, collectedAmountOre: 0 }
      : payment.parts.length === 1
        ? { method: payment.parts[0]!.method, collectedAmountOre: payment.parts[0]!.amountOre, terminalRef: payment.parts[0]!.terminalRef }
        : { collections: payment.parts };
  return action(t, 'complete', { ...body, ...proof });
}

export function failTask(t: TaskRef, reason: FailReason, note: string): Promise<SendResult> {
  return action(t, 'fail', { reason, ...(note ? { note } : {}) });
}

export async function startShift(restaurantId: string) {
  return (await api.POST('/api/v1/delivery/shifts/start', { body: { restaurantId } })).data!;
}

export async function endShift(shiftId: string) {
  return (await api.POST('/api/v1/delivery/shifts/{shiftId}/end', { params: { path: { shiftId } } })).data!;
}

// ---- Money -------------------------------------------------------------------------------------

/** Nothing to collect when the order was paid online. */
export const isPrepaid = (t: Pick<Task, 'payment'>) => !t.payment || t.payment.status === 'paid' || t.payment.amountDueOre === 0;
export const amountDue = (t: Pick<Task, 'payment'>) => (isPrepaid(t) ? 0 : t.payment!.amountDueOre);

/** What a finished task brought in, by method (split payments count as "mixed" and are not split here). */
export function collected(t: Task): { cash: number; terminal: number } {
  const p = t.payment;
  if (t.status !== 'delivered' || !p || !p.collectionMethod || p.collectionMethod === 'prepaid') return { cash: 0, terminal: 0 };
  const total = p.amountDueOre + (p.collectedDifferenceOre ?? 0);
  return p.collectionMethod === 'cash'
    ? { cash: total, terminal: 0 }
    : p.collectionMethod === 'terminal'
      ? { cash: 0, terminal: total }
      : { cash: 0, terminal: 0 };
}

/** Totals of the tasks finished since `since` (the shift start). */
export function shiftTotals(tasks: Task[], since: string, restaurantId: string) {
  const mine = tasks.filter((t) => t.restaurant.id === restaurantId && (t.deliveredAt ?? t.failedAt ?? '') >= since);
  const delivered = mine.filter((t) => t.status === 'delivered');
  return {
    delivered: delivered.length,
    failed: mine.filter((t) => t.status === 'failed').length,
    cash: delivered.reduce((n, t) => n + collected(t).cash, 0),
    terminal: delivered.reduce((n, t) => n + collected(t).terminal, 0),
    mixed: delivered.filter((t) => (t.payment?.collectionMethod as string | null) === 'mixed').length,
  };
}
