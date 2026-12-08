'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';

/**
 * Offline queue for driver task actions (08 §1: "offline-tolerant").
 *
 * A step, completion or failure that can't reach the server (no network, or the connection drops
 * mid-request) is stored in `localStorage` with its idempotency key and sent again when the
 * browser is back online. The same key is reused, so a request that did reach the server before the
 * connection dropped is not applied twice. Shift start/end are not queued: they need the server's answer.
 *
 * One action per task at a time: the next step depends on the server's new state and version.
 */

export type QueuedKind = 'accept' | 'picked-up' | 'out-for-delivery' | 'complete' | 'fail';

export interface QueuedAction {
  key: string; // idempotency key, also the queue id
  taskId: string;
  orderNumber: string;
  kind: QueuedKind;
  body: Record<string, unknown>;
  queuedAt: number;
}

export type SendResult = { queued: false } | { queued: true };

const STORAGE_KEY = 'rdk.driver.outbox.v1';
const CHANGE = 'rdk-driver-outbox';
const EMPTY: QueuedAction[] = [];

let cache: { raw: string | null; items: QueuedAction[] } = { raw: null, items: EMPTY };

function read(): QueuedAction[] {
  if (typeof window === 'undefined') return EMPTY;
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw !== cache.raw) {
    let items = EMPTY;
    try {
      items = raw ? (JSON.parse(raw) as QueuedAction[]) : EMPTY;
    } catch {
      items = EMPTY;
    }
    cache = { raw, items };
  }
  return cache.items;
}

function write(items: QueuedAction[]) {
  if (items.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  else localStorage.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGE));
}

const remove = (key: string) => write(read().filter((a) => a.key !== key));

/** A failure that means "never reached a server answer": worth retrying later. */
export const isNetworkError = (e: unknown) => !isApiError(e) && (e instanceof TypeError || (typeof navigator !== 'undefined' && !navigator.onLine));

async function post(action: QueuedAction): Promise<{ version?: number }> {
  const params = { path: { taskId: action.taskId }, header: { 'idempotency-key': action.key } };
  const body = action.body as never;
  switch (action.kind) {
    case 'accept':
      return (await api.POST('/api/v1/delivery/tasks/{taskId}/accept', { params, body })).data!;
    case 'picked-up':
      return (await api.POST('/api/v1/delivery/tasks/{taskId}/picked-up', { params, body })).data!;
    case 'out-for-delivery':
      return (await api.POST('/api/v1/delivery/tasks/{taskId}/out-for-delivery', { params, body })).data!;
    case 'complete':
      return (await api.POST('/api/v1/delivery/tasks/{taskId}/complete', { params, body })).data!;
    case 'fail':
      return (await api.POST('/api/v1/delivery/tasks/{taskId}/fail', { params, body })).data!;
  }
}

/**
 * Send an action now; if the network is down, queue it instead. Server errors (validation,
 * version conflict, …) are thrown as usual so the screen can show them.
 */
export async function sendOrQueue(action: Omit<QueuedAction, 'key' | 'queuedAt'>): Promise<SendResult> {
  if (read().some((a) => a.taskId === action.taskId)) throw new QueueBusyError();
  const full: QueuedAction = { ...action, key: crypto.randomUUID(), queuedAt: Date.now() };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    write([...read(), full]);
    return { queued: true };
  }
  try {
    await post(full);
    return { queued: false };
  } catch (e) {
    if (!isNetworkError(e)) throw e;
    write([...read(), full]);
    return { queued: true };
  }
}

/** A task already has an action waiting to be sent. */
export class QueueBusyError extends Error {
  constructor() {
    super('An action for this task is already waiting to be sent');
    this.name = 'QueueBusyError';
  }
}

export interface ReplayOutcome {
  sent: QueuedAction[];
  rejected: { action: QueuedAction; error: unknown }[];
  pending: number;
}

let replaying: Promise<ReplayOutcome> | null = null;

/** Send queued actions oldest first. Stops at the first network failure; a server refusal drops the action. */
export function replayOutbox(): Promise<ReplayOutcome> {
  replaying ??= (async () => {
    const outcome: ReplayOutcome = { sent: [], rejected: [], pending: 0 };
    for (const action of read()) {
      try {
        await post(action);
        remove(action.key);
        outcome.sent.push(action);
      } catch (error) {
        if (isNetworkError(error)) break;
        remove(action.key);
        outcome.rejected.push({ action, error });
      }
    }
    outcome.pending = read().length;
    return outcome;
  })().finally(() => {
    replaying = null;
  });
  return replaying;
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE, onChange);
  window.addEventListener('storage', onChange); // other tabs
  return () => {
    window.removeEventListener(CHANGE, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** The queued actions (live). */
export function useOutbox(): QueuedAction[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** The queued action for one task, if any. */
export function useQueuedFor(taskId: string): QueuedAction | undefined {
  return useOutbox().find((a) => a.taskId === taskId);
}

/**
 * Replays the queue when the app opens and whenever the browser comes back online, then
 * refreshes the driver's data. `onOutcome` reports what was sent or refused.
 */
export function useOutboxReplay(onOutcome: (outcome: ReplayOutcome) => void, refresh: () => void) {
  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!read().length || !navigator.onLine) return;
      const outcome = await replayOutbox();
      if (cancelled) return;
      if (outcome.sent.length || outcome.rejected.length) {
        onOutcome(outcome);
        refresh();
      }
    }
    void run();
    window.addEventListener('online', run);
    return () => {
      cancelled = true;
      window.removeEventListener('online', run);
    };
  }, [onOutcome, refresh]);
}
