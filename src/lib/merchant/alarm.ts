'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { readVolume, VOLUME_KEY } from './device-settings';

// ---- A clock for countdowns (browser only; no current time during prerender) -------------------

const SECOND = 1000;
const listeners = new Set<() => void>();
let timer: number | null = null;
const subscribeSeconds = (onChange: () => void) => {
  listeners.add(onChange);
  timer ??= window.setInterval(() => listeners.forEach((l) => l()), SECOND);
  return () => {
    listeners.delete(onChange);
    if (listeners.size === 0 && timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
};
const secondSnapshot = () => Math.floor(Date.now() / SECOND) * SECOND;
const serverSnapshot = () => null;

/** The current time, updated every second; `null` while rendering on the server. */
export function useNow(): number | null {
  return useSyncExternalStore(subscribeSeconds, secondSnapshot, serverSnapshot);
}

// ---- New-order alarm (P01 §6) ------------------------------------------------------------------

const SOUND_KEY = 'rdk.merchant.sound';
const REPEAT_MS = 20_000;

const soundListeners = new Set<() => void>();
const subscribeSound = (onChange: () => void) => {
  soundListeners.add(onChange);
  const onStorage = (e: StorageEvent) => e.key === SOUND_KEY && onChange();
  window.addEventListener('storage', onStorage);
  return () => {
    soundListeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
};
const soundSnapshot = () => window.localStorage.getItem(SOUND_KEY) !== 'off';
const soundServerSnapshot = () => true;

/** Sound on or off for this device (kept in localStorage, shared by the board and the KDS). */
export function useSoundSetting(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribeSound, soundSnapshot, soundServerSnapshot);
  const set = useCallback((next: boolean) => {
    window.localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    soundListeners.forEach((l) => l());
  }, []);
  return [on, set];
}

let audio: AudioContext | null = null;

/** Peak gain at full volume; the M20 volume setting (0–100) scales it. */
const MAX_GAIN = 0.5;

function chime(ctx: AudioContext) {
  const peak = Math.max(0.0002, (readVolume(window.localStorage.getItem(VOLUME_KEY)) / 100) * MAX_GAIN);
  const t0 = ctx.currentTime;
  [880, 1175, 880].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const start = t0 + i * 0.22;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.21);
  });
}

/**
 * Rings while `pending` > 0: a chime now and every 20 s, plus "(n) …" in the tab title.
 * Browsers block sound until the page has been clicked; `blocked` says so, `unlock` fixes it.
 */
export function useOrderAlarm(pending: number, titleText: string) {
  const [soundOn, setSoundOn] = useSoundSetting();
  const [blocked, setBlocked] = useState(false);
  const baseTitle = useRef<string | null>(null);

  const ring = useCallback(() => {
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') {
        void audio.resume().catch(() => undefined);
        if (audio.state === 'suspended') {
          setBlocked(true);
          return;
        }
      }
      setBlocked(false);
      chime(audio);
    } catch {
      setBlocked(true);
    }
  }, []);

  useEffect(() => {
    if (pending === 0 || !soundOn) return;
    const first = window.setTimeout(ring, 0);
    const again = window.setInterval(ring, REPEAT_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(again);
    };
  }, [pending, soundOn, ring]);

  useEffect(() => {
    baseTitle.current ??= document.title;
    const base = baseTitle.current;
    document.title = pending > 0 ? `(${pending}) ${titleText} · ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [pending, titleText]);

  const unlock = useCallback(() => {
    audio ??= new AudioContext();
    void audio.resume().then(() => {
      setBlocked(false);
      if (pending > 0) chime(audio!);
    });
  }, [pending]);

  return { soundOn, setSoundOn, blocked: blocked && soundOn && pending > 0, unlock };
}

/** Plays the new-order chime once (M20 "Test"); false when the browser refused to play sound. */
export async function testChime(): Promise<boolean> {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') await audio.resume();
    if (audio.state === 'suspended') return false;
    chime(audio);
    return true;
  } catch {
    return false;
  }
}
