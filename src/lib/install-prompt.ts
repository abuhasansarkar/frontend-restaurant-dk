'use client';

import { useSyncExternalStore } from 'react';

/** Chrome/Edge/Android fire this before offering to install; the page may show its own button instead. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISSED = 'rdk.install.dismissed.v1';

type InstallState = { kind: 'hidden' } | { kind: 'prompt' } | { kind: 'ios' };

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let dismissed = false;
let snapshot: InstallState = { kind: 'hidden' };
const listeners = new Set<() => void>();

/** iPhone/iPad Safari has no install event: installing is "Share → Add to Home Screen". */
export function isIosSafari(userAgent: string, maxTouchPoints = 0) {
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return ios && /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS/.test(userAgent);
}

function standalone() {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function compute(): InstallState {
  if (installed || dismissed || standalone()) return { kind: 'hidden' };
  if (deferred) return { kind: 'prompt' };
  if (isIosSafari(navigator.userAgent, navigator.maxTouchPoints)) return { kind: 'ios' };
  return { kind: 'hidden' };
}

function emit() {
  const next = compute();
  if (next.kind !== snapshot.kind) snapshot = next;
  listeners.forEach((l) => l());
}

let started = false;
function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  dismissed = localStorage.getItem(DISMISSED) === '1';
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    emit();
  });
  snapshot = compute();
}

// Listen from the moment the driver app's code loads: the event may fire before the card mounts.
start();

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const hiddenState: InstallState = { kind: 'hidden' };

/** Whether to offer installing the app (driver PWA, D01), and the actions for it. */
export function useInstallPrompt() {
  const state = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => hiddenState,
  );
  return {
    state,
    /** Shows the browser's own install dialog. */
    async install() {
      if (!deferred) return;
      const event = deferred;
      deferred = null;
      await event.prompt();
      const { outcome } = await event.userChoice;
      if (outcome === 'accepted') installed = true;
      emit();
    },
    /** "Not now": remembered on this device. */
    dismiss() {
      dismissed = true;
      localStorage.setItem(DISMISSED, '1');
      emit();
    },
  };
}
