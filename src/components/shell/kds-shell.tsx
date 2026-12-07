'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/cn';
import { formatTime } from '@/lib/format';
import { useLocale, useT } from '@/i18n/client';
import { useOnline } from '@/components/ui/states';
import { LanguageSwitch } from './language-switch';

/** Clock that only runs in the browser (no current time during prerender). */
const MINUTE = 60_000;
const subscribeClock = (onChange: () => void) => {
  const timer = window.setInterval(onChange, 15_000);
  return () => window.clearInterval(timer);
};
// Snapshot is the current minute, so it only changes when the displayed time does.
const clockSnapshot = () => Math.floor(Date.now() / MINUTE);
const serverClockSnapshot = () => null;

function Clock() {
  const locale = useLocale();
  const minute = useSyncExternalStore(subscribeClock, clockSnapshot, serverClockSnapshot);
  return (
    <span className="tnum text-h3 font-semibold">{minute === null ? ' ' : formatTime(minute * MINUTE, locale)}</span>
  );
}

/** Kitchen display shell: fullscreen dark theme, no sidebar (01 §2.5, P04). */
export function KdsShell({ restaurantName, children }: { restaurantName?: string; children: ReactNode }) {
  const t = useT();
  const online = useOnline();
  const [sound, setSound] = useState(true);
  return (
    <div className="flex min-h-dvh flex-col bg-kds-bg text-kds-text">
      <header className="flex h-16 items-center gap-4 border-b border-white/10 px-4 md:px-6">
        <p className="text-body-lg font-bold">{restaurantName ?? t('brand.kitchen')}</p>
        <span
          role="status"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-caption font-semibold',
            online ? 'bg-kds-ok/15 text-kds-ok' : 'bg-kds-danger/15 text-kds-danger',
          )}
        >
          <span aria-hidden className={cn('size-2 rounded-full', online ? 'bg-kds-ok' : 'bg-kds-danger')} />
          {online ? t('common.live') : t('common.offline')}
        </span>
        <div className="flex-1" />
        <Clock />
        <button
          type="button"
          onClick={() => setSound((v) => !v)}
          aria-pressed={sound}
          className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-caption font-semibold hover:bg-kds-surface focus-visible:outline-2 focus-visible:outline-kds-accent"
        >
          {sound ? <Volume2 aria-hidden className="size-5" /> : <VolumeX aria-hidden className="size-5" />}
          {sound ? t('kitchen.soundOn') : t('kitchen.soundOff')}
        </button>
        <LanguageSwitch tone="dark" />
      </header>
      <main id="main" className="flex-1 p-4 md:p-6">
        {children}
      </main>
    </div>
  );
}
