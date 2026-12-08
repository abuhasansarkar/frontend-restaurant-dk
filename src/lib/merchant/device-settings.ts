'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Settings that belong to this device, not the person (M20): kept in localStorage and shared by
 * every tab. `read` turns the stored text into the value; the server render uses `fallback`.
 */
function useLocalSetting<T>(key: string, fallback: T, read: (raw: string | null) => T, write: (value: T) => string): [T, (value: T) => void] {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const onStorage = (e: StorageEvent) => (e.key === key || e.key === null) && onChange();
      const onLocal = (e: Event) => (e as CustomEvent<string>).detail === key && onChange();
      window.addEventListener('storage', onStorage);
      window.addEventListener('rdk-setting', onLocal);
      return () => {
        window.removeEventListener('storage', onStorage);
        window.removeEventListener('rdk-setting', onLocal);
      };
    },
    [key],
  );
  const value = useSyncExternalStore(
    subscribe,
    () => read(window.localStorage.getItem(key)),
    () => fallback,
  );
  const set = useCallback(
    (next: T) => {
      window.localStorage.setItem(key, write(next));
      window.dispatchEvent(new CustomEvent('rdk-setting', { detail: key }));
    },
    [key, write],
  );
  return [value, set];
}

export const VOLUME_KEY = 'rdk.merchant.volume';
const AUTOPRINT_KEY = 'rdk.merchant.autoprint';
const DEFAULT_VOLUME = 70;

/** Alarm volume 0–100 (default 70). */
export const readVolume = (raw: string | null) => {
  const n = raw === null ? NaN : Number(raw);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : DEFAULT_VOLUME;
};
const writeNumber = (n: number) => String(n);
export const useVolume = () => useLocalSetting(VOLUME_KEY, DEFAULT_VOLUME, readVolume, writeNumber);

const readBool = (raw: string | null) => raw === 'on';
const writeBool = (on: boolean) => (on ? 'on' : 'off');
/** Print the kitchen ticket after accepting an order (P05 §6), off by default. */
export const useAutoPrint = () => useLocalSetting(AUTOPRINT_KEY, false, readBool, writeBool);
export const autoPrintOn = () => typeof window !== 'undefined' && readBool(window.localStorage.getItem(AUTOPRINT_KEY));
