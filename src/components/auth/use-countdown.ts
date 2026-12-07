'use client';

import { useEffect, useState } from 'react';

/**
 * Seconds left until `until` (ms timestamp), ticking every second; 0 when done or unset.
 * Starts a countdown with `start(seconds)`.
 */
export function useCountdown() {
  const [until, setUntil] = useState<number | null>(null);
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (until === null) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) setUntil(null);
    };
    const timer = window.setInterval(tick, 1000);
    const first = window.setTimeout(tick, 0);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(first);
    };
  }, [until]);

  return {
    left,
    active: until !== null && left > 0,
    start: (seconds: number) => {
      setLeft(Math.ceil(seconds));
      setUntil(Date.now() + seconds * 1000);
    },
  };
}
