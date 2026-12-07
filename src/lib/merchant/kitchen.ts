'use client';

import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import { getSocket, joinRoom } from '@/lib/realtime';

export type KitchenTicket = Schemas['KitchenTicket'];
export type KitchenQueue = { serverTime: string; tickets: KitchenTicket[]; /** server − device clock, ms */ skew: number };

export const kitchenKey = (rid: string) => ['kitchen', rid, 'queue'] as const;

/** The queue, with the device clock's offset from the server so late colours are right. */
export function useKitchenQueue(rid: string) {
  return useQuery({
    queryKey: kitchenKey(rid),
    queryFn: async (): Promise<KitchenQueue> => {
      const sent = Date.now();
      const { data } = await api.GET('/api/v1/merchant/restaurants/{restaurantId}/kitchen/queue', { params: { path: { restaurantId: rid } } });
      const body = data as unknown as { serverTime: string; tickets: KitchenTicket[] };
      const midpoint = (sent + Date.now()) / 2;
      return { ...body, skew: new Date(body.serverTime).getTime() - midpoint };
    },
    // A safety net only; the socket drives updates.
    refetchInterval: 60_000,
  });
}

const KITCHEN_EVENTS = [
  'order.placed',
  'order.accepted',
  'order.updated',
  'order.cancelled',
  'kitchen.item_done',
  'kitchen.item_undone',
  'kitchen.acknowledged',
];

/** Join `kitchen:{rid}` and refetch on every event and (re)connect. */
export function useKitchenRoom(rid: string) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const socket = getSocket();
    const leave = joinRoom(`kitchen:${rid}`);
    const refresh = () => void queryClient.invalidateQueries({ queryKey: kitchenKey(rid) });
    for (const e of KITCHEN_EVENTS) socket.on(e, refresh);
    socket.on('connect', refresh);
    return () => {
      leave();
      for (const e of KITCHEN_EVENTS) socket.off(e, refresh);
      socket.off('connect', refresh);
    };
  }, [queryClient, rid]);
}

export type KitchenAction =
  | { kind: 'accept'; prepMinutes: number }
  | { kind: 'status'; to: 'preparing' | 'ready' }
  | { kind: 'acknowledge' }
  | { kind: 'itemDone'; itemId: string; done: boolean };

export async function runKitchenAction(rid: string, ticket: Pick<KitchenTicket, 'id' | 'version'>, action: KitchenAction): Promise<void> {
  const path = { restaurantId: rid, orderId: ticket.id };
  switch (action.kind) {
    case 'accept':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/kitchen/orders/{orderId}/accept', {
        params: { path },
        body: { prepMinutes: action.prepMinutes, version: ticket.version },
      });
      return;
    case 'status':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/kitchen/orders/{orderId}/status', {
        params: { path },
        body: { to: action.to, version: ticket.version },
      });
      return;
    case 'acknowledge':
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/kitchen/orders/{orderId}/acknowledge', { params: { path } });
      return;
    case 'itemDone': {
      const p = { params: { path: { ...path, itemId: action.itemId } } };
      if (action.done) await api.POST('/api/v1/merchant/restaurants/{restaurantId}/kitchen/orders/{orderId}/items/{itemId}/done', p);
      else await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/kitchen/orders/{orderId}/items/{itemId}/done', p);
      return;
    }
  }
}

/** Ticket timing state at `now` (server time). */
export type Lateness = 'new' | 'ok' | 'warn' | 'late' | 'ready' | 'cancelled';
export function latenessOf(t: KitchenTicket, now: number | null): Lateness {
  if (t.cancelled) return 'cancelled';
  if (t.status === 'ready') return 'ready';
  if (t.status === 'placed') return 'new';
  if (now === null) return 'ok';
  if (t.dueAt && now > new Date(t.dueAt).getTime()) return 'late';
  if (t.warnAt && now > new Date(t.warnAt).getTime()) return 'warn';
  return 'ok';
}

/** Keep the screen on while the display is open (where the browser allows it). */
export function useWakeLock() {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } };
    if (!nav.wakeLock) return;
    let lock: Sentinel | null = null;
    let stopped = false;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      nav.wakeLock!.request('screen').then(
        (l) => {
          if (stopped) void l.release();
          else lock = l;
        },
        () => undefined,
      );
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}
