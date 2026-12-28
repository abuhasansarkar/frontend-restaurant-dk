'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { LogOut, Maximize, Minimize, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useSession } from '@/lib/auth/session';
import { useLogout } from '@/lib/auth/use-logout';
import { formatTime } from '@/lib/format';
import { useSoundSetting } from '@/lib/merchant/alarm';
import { useSocketConnected } from '@/lib/realtime';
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
  return <span className="tnum text-h3 font-semibold">{minute === null ? ' ' : formatTime(minute * MINUTE, locale)}</span>;
}

const subscribeFullscreen = (onChange: () => void) => {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
};

function FullscreenButton() {
  const t = useT();
  const full = useSyncExternalStore(
    subscribeFullscreen,
    () => !!document.fullscreenElement,
    () => false,
  );
  return (
    <button
      type="button"
      onClick={() => (full ? void document.exitFullscreen() : void document.documentElement.requestFullscreen?.().catch(() => undefined))}
      aria-pressed={full}
      className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-caption font-semibold hover:bg-kds-surface focus-visible:outline-2 focus-visible:outline-kds-accent"
    >
      {full ? <Minimize aria-hidden className="size-5" /> : <Maximize aria-hidden className="size-5" />}
      <span className="hidden md:inline">{t('kitchen.fullscreen')}</span>
    </button>
  );
}

/**
 * Sign out for kitchen staff who logged in with their own account. A paired kitchen device has no
 * button: it stays signed in until the owner revokes it (Enheder).
 */
function StaffSignOut() {
  const t = useT();
  const session = useSession();
  const logout = useLogout('/merchant/login');
  if (!session.data || session.data.user.kind === 'device') return null;
  return (
    <button
      type="button"
      onClick={logout}
      className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-caption font-semibold hover:bg-kds-surface focus-visible:outline-2 focus-visible:outline-kds-accent"
    >
      <LogOut aria-hidden className="size-5" />
      <span className="hidden md:inline">{t('common.logout')}</span>
    </button>
  );
}

/** Kitchen display shell: fullscreen dark theme, no sidebar (01 §2.5, P04). */
export function KdsShell({
  restaurantName,
  viewer,
  queueCount,
  children,
}: {
  restaurantName?: string;
  /** Who is signed in and as what, e.g. "Omar Said · Kitchen". */
  viewer?: string;
  queueCount?: number;
  children: ReactNode;
}) {
  const t = useT();
  const online = useOnline();
  const socket = useSocketConnected();
  const live = online && socket !== false;
  const [sound, setSound] = useSoundSetting();
  return (
    <div className="flex min-h-dvh flex-col bg-kds-bg text-kds-text">
      <header className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/10 px-4 py-2 md:px-6">
        <div className="min-w-0">
          <h1 className="text-body-lg font-bold">
            {restaurantName ?? t('brand.kitchen')} <span className="font-normal text-kds-muted">· {t('nav.kitchenDisplay')}</span>
          </h1>
          {viewer ? <p className="text-caption text-kds-muted">{viewer}</p> : null}
        </div>
        <span
          role="status"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-caption font-semibold',
            live ? 'bg-kds-ok/15 text-kds-ok' : 'bg-kds-danger/15 text-kds-danger',
          )}
        >
          <span aria-hidden className={cn('size-2 rounded-full', live ? 'bg-kds-ok' : 'bg-kds-danger')} />
          {live ? t('common.live') : t('common.offline')}
        </span>
        {queueCount !== undefined ? <span className="tnum text-body font-semibold">{t('kitchen.queue', { count: queueCount })}</span> : null}
        <div className="flex-1" />
        <Clock />
        <button
          type="button"
          onClick={() => setSound(!sound)}
          aria-pressed={sound}
          className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-caption font-semibold hover:bg-kds-surface focus-visible:outline-2 focus-visible:outline-kds-accent"
        >
          {sound ? <Volume2 aria-hidden className="size-5" /> : <VolumeX aria-hidden className="size-5" />}
          {sound ? t('kitchen.soundOn') : t('kitchen.soundOff')}
        </button>
        <FullscreenButton />
        <LanguageSwitch tone="dark" />
        <StaffSignOut />
      </header>
      {!live ? (
        <p role="alert" className="bg-kds-danger px-4 py-2 text-center font-semibold text-white">
          {t('kitchen.offline')}
        </p>
      ) : null}
      <main id="main" className="flex-1 p-4 md:p-6">
        {children}
      </main>
    </div>
  );
}
