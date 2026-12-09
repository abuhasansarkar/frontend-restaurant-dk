'use client';

import { useSyncExternalStore } from 'react';

/** A restaurant the visitor opened, kept on this device only (no account needed). */
export type RecentRestaurant = { id: string; slug: string; name: string; logo: string | null; at: number };

const KEY = 'rdk.recent.v1';
const MAX = 8;
const EMPTY: RecentRestaurant[] = [];
const listeners = new Set<() => void>();
let cache: { raw: string | null; list: RecentRestaurant[] } = { raw: null, list: EMPTY };

function read(): RecentRestaurant[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cache.raw) return cache.list;
  let list: RecentRestaurant[] = EMPTY;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      list = parsed
        .filter(
          (r): r is RecentRestaurant => !!r && typeof r === 'object' && typeof r.id === 'string' && typeof r.slug === 'string' && typeof r.name === 'string',
        )
        .slice(0, MAX);
    }
  } catch {
    list = EMPTY;
  }
  cache = { raw, list };
  return list;
}

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export const recentActions = {
  /** Moves the restaurant to the front; keeps the newest MAX. */
  add(entry: Omit<RecentRestaurant, 'at'>) {
    const next = [{ ...entry, at: Date.now() }, ...read().filter((r) => r.id !== entry.id)].slice(0, MAX);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      return;
    }
    emit();
  },
  clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      return;
    }
    emit();
  },
};

/** Recently viewed restaurants, newest first. Empty on the server and during hydration. */
export function useRecentRestaurants(): RecentRestaurant[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
