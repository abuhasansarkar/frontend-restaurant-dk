'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api/client';

/**
 * Service worker and Web Push (08 §1, F18 §8). The worker is `public/sw.js`.
 *
 * It registers in production builds only: in `next dev` a worker gets in the way of hot reload.
 * Set `NEXT_PUBLIC_SW_DEV=true` to try it in development.
 */
export const SW_ENABLED = process.env.NODE_ENV === 'production' || process.env.NEXT_PUBLIC_SW_DEV === 'true';

const SUBSCRIPTION_ID = 'rdk.push.subscription.v1';

export function swSupported() {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
}

/** Registers `/sw.js` once per page load. */
export function useServiceWorker() {
  useEffect(() => {
    if (!swSupported()) return;
    if (!SW_ENABLED) {
      // A worker left behind by a production build on this origin (e.g. `next start` on the same port)
      // would keep serving its cached CSS and JS to `next dev`: remove it and its caches.
      void navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => void r.unregister()));
      if ('caches' in window) void caches.keys().then((keys) => keys.filter((k) => k.startsWith('rdk-')).forEach((k) => void caches.delete(k)));
      return;
    }
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // No worker (private mode, blocked): the app works without it.
    });
  }, []);
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/**
 * - `unsupported`: no service worker or Push API (e.g. iOS Safari outside an installed app);
 * - `unavailable`: the server has no VAPID key configured;
 * - `denied`: the user blocked notifications in the browser;
 * - `off` / `on`: whether this browser is subscribed.
 */
export type PushState = 'loading' | 'unsupported' | 'unavailable' | 'error' | 'denied' | 'off' | 'on';

async function publicKey(): Promise<string | null> {
  const res = await api.GET('/api/v1/push/public-key');
  return (res.data as { publicKey: string | null } | undefined)?.publicKey ?? null;
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration('/')) ?? navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

function snapshot(sub: PushSubscription) {
  const { endpoint, keys } = sub.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('Missing push keys');
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

function matchesKey(sub: PushSubscription, key: string) {
  const actual = sub.options.applicationServerKey;
  if (!actual) return true;
  const bytes = new Uint8Array(actual),
    expected = urlBase64ToUint8Array(key);
  return bytes.length === expected.length && expected.every((b, i) => bytes[i] === b);
}

/** Push on/off for this browser, for the signed-in user (or a verified guest). */
export function usePush() {
  const [state, setState] = useState<PushState>('loading');
  const [busy, setBusy] = useState(false);

  const version = useRef({ value: 0 });
  const changing = useRef(false);
  const refresh = useCallback(async () => {
    if (changing.current) return;
    const id = ++version.current.value;
    if (!SW_ENABLED || !swSupported() || !('PushManager' in window) || !('Notification' in window)) return setState('unsupported');
    if (Notification.permission === 'denied') return setState('denied');
    try {
      const key = await publicKey();
      if (id !== version.current.value) return;
      if (!key) return setState('unavailable');
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager.getSubscription();
      const saved =
        sub && matchesKey(sub, key) && Notification.permission === 'granted'
          ? (await api.POST('/api/v1/me/push-subscriptions/status', { body: snapshot(sub) })).data?.id
          : null;
      if (id !== version.current.value) return;
      if (saved) localStorage.setItem(SUBSCRIPTION_ID, saved);
      else localStorage.removeItem(SUBSCRIPTION_ID);
      setState(saved ? 'on' : 'off');
    } catch {
      if (id === version.current.value) setState('error');
    }
  }, []);

  useEffect(() => {
    const sequence = version.current;
    // Feature detection reads browser state, so it runs after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 60000);
    return () => {
      sequence.value++;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [refresh]);

  /** Asks for permission, subscribes and saves the subscription. Throws on a server error. */
  const enable = useCallback(async () => {
    if (changing.current) return false;
    changing.current = true;
    version.current.value++;
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off');
        return false;
      }
      const key = await publicKey();
      if (!key) {
        setState('unavailable');
        return false;
      }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (sub && !matchesKey(sub, key)) {
        await unsubscribePush();
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
      const json = snapshot(sub);
      const saved = (await api.POST('/api/v1/me/push-subscriptions', { body: { endpoint: json.endpoint, keys: json.keys } })).data!;
      localStorage.setItem(SUBSCRIPTION_ID, saved.id);
      setState('on');
      return true;
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    if (changing.current) return false;
    changing.current = true;
    version.current.value++;
    setBusy(true);
    try {
      await unsubscribePush();
      setState('off');
      return true;
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }, []);

  return { state, busy, enable, disable, refresh };
}

/** Removes this browser's subscription on the server and in the browser. Safe to call when there is none. */
export async function unsubscribePush() {
  const id = typeof localStorage !== 'undefined' ? localStorage.getItem(SUBSCRIPTION_ID) : null;
  if (id) {
    try {
      await api.DELETE('/api/v1/me/push-subscriptions/{id}', { params: { path: { id } } });
    } catch {
      // Already gone, or signed out: the server drops dead subscriptions itself.
    }
    localStorage.removeItem(SUBSCRIPTION_ID);
  }
  if (!swSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
}

/**
 * Sign-out clean-up: stop push for this browser (the next person on the device must not get the
 * previous user's notifications) and drop the cached driver pages.
 */
export async function clearDeviceOnLogout() {
  await unsubscribePush().catch(() => undefined);
  if (swSupported()) (await navigator.serviceWorker.getRegistration('/'))?.active?.postMessage('clear-pages');
}
