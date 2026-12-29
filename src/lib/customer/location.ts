'use client';

import { useSyncExternalStore } from 'react';
import { LOCATION_KEY } from './location-key';

/** The address the customer browses for, and delivery vs pickup (C01 header). Kept in localStorage. */
export interface SelectedAddress {
  /** null = a whole postcode ("2200 København N"): enough to look around, not to deliver to. */
  providerId: string | null;
  text: string;
  postcode: string;
  city: string;
  lat: number;
  lng: number;
}

/** A house, so food can be delivered there. */
export type ExactAddress = SelectedAddress & { providerId: string };

export type Mode = 'delivery' | 'pickup';

export interface LocationState {
  address: SelectedAddress | null;
  mode: Mode;
}

const KEY = LOCATION_KEY;
const DEFAULT: LocationState = { address: null, mode: 'delivery' };
const listeners = new Set<() => void>();

let cachedRaw: string | null | undefined;
let cached: LocationState = DEFAULT;

function read(): LocationState {
  const raw = window.localStorage.getItem(KEY);
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<LocationState>) : {};
    cached = {
      address: parsed.address && typeof parsed.address.lat === 'number' ? parsed.address : null,
      mode: parsed.mode === 'pickup' ? 'pickup' : 'delivery',
    };
  } catch {
    cached = DEFAULT;
  }
  return cached;
}

function write(next: LocationState) {
  window.localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Current location state. `undefined` during server rendering and hydration (the browser's
 * value is unknown there), so callers render a neutral placeholder first.
 */
export function useLocationState(): LocationState | undefined {
  return useSyncExternalStore(subscribe, read, () => undefined);
}

export const locationActions = {
  setAddress(address: SelectedAddress) {
    write({ ...read(), address });
  },
  setMode(mode: Mode) {
    write({ ...read(), mode });
  },
};
