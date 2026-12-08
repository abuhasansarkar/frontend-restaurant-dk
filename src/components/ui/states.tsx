'use client';

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { CircleAlert, Inbox, Lock, WifiOff } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n/client';
import { isApiError } from '@/lib/api/errors';
import { Button } from './button';

/** Page and section states (docs/frontend-ui-design/11 §1). */

interface StateLayoutProps {
  icon: ReactNode;
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** `page` fills the content area; `section` sits inside a card. */
  variant?: 'page' | 'section';
  role?: 'alert' | 'status';
}

function StateLayout({ icon, title, body, action, className, variant = 'section', role }: StateLayoutProps) {
  return (
    <div role={role} className={cn('mx-auto flex max-w-md flex-col items-center text-center', variant === 'page' ? 'py-20' : 'py-10', className)}>
      <span className="flex size-14 items-center justify-center rounded-full bg-brand-50 text-brand-800 [&_svg]:size-7">{icon}</span>
      {/* A page-level state replaces the page, so its title is the page's h1. */}
      {variant === 'page' ? (
        <h1 className="mt-4 text-h3 font-semibold text-ink-900">{title}</h1>
      ) : (
        <h2 className="mt-4 text-h3 font-semibold text-ink-900">{title}</h2>
      )}
      {body ? <p className="mt-1 text-body text-ink-600">{body}</p> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function EmptyState({ icon = <Inbox />, ...props }: Omit<StateLayoutProps, 'icon' | 'role'> & { icon?: ReactNode }) {
  return <StateLayout icon={icon} {...props} />;
}

/** Error with retry and the request id as a reference for support. */
export function ErrorState({
  error,
  onRetry,
  title,
  body,
  variant,
  className,
}: {
  error?: unknown;
  onRetry?: () => void;
  title?: ReactNode;
  body?: ReactNode;
  variant?: 'page' | 'section';
  className?: string;
}) {
  const t = useT();
  const online = useOnline();
  // No server answer (offline, or the request never got through): say so, and try again shortly
  // after the connection is back. The short delay lets the network settle after the `online` event.
  const offline = !isApiError(error) && (!online || error instanceof TypeError);
  // Callers pass a new `onRetry` on every render; keep the latest without restarting the timers.
  const retryRef = useRef(onRetry);
  useEffect(() => {
    retryRef.current = onRetry;
  });
  useEffect(() => {
    if (!offline || !online || !retryRef.current) return;
    // Back online (or online but the server was unreachable): retry shortly, then now and then.
    const retry = () => retryRef.current?.();
    const soon = setTimeout(retry, 1500);
    const poll = setInterval(retry, 15_000);
    return () => {
      clearTimeout(soon);
      clearInterval(poll);
    };
  }, [offline, online]);
  if (offline) {
    return (
      <StateLayout
        role="status"
        icon={<WifiOff />}
        title={t('system.offlineTitle')}
        body={t('system.offlineBody')}
        action={onRetry ? <Button onClick={onRetry}>{t('common.retry')}</Button> : undefined}
        variant={variant}
        className={className}
      />
    );
  }
  const ref = isApiError(error)
    ? error.requestId
    : error && typeof error === 'object' && 'digest' in error
      ? String((error as { digest?: unknown }).digest ?? '')
      : undefined;
  return (
    <StateLayout
      role="alert"
      icon={<CircleAlert />}
      title={title ?? t('system.errorTitle')}
      body={
        <>
          {body ?? t('system.errorBody')}
          {ref ? <span className="mt-2 block font-mono text-caption text-ink-500">{t('system.errorRef', { ref })}</span> : null}
        </>
      }
      action={onRetry ? <Button onClick={onRetry}>{t('common.retry')}</Button> : undefined}
      variant={variant}
      className={className}
    />
  );
}

export function PermissionState({ variant = 'page', className }: { variant?: 'page' | 'section'; className?: string }) {
  const t = useT();
  return <StateLayout icon={<Lock />} title={t('system.noPermissionTitle')} body={t('system.noPermissionBody')} variant={variant} className={className} />;
}

/** Tracks navigator.onLine. Starts as online so server and client render the same. */
const subscribeOnline = (onChange: () => void) => {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
};

export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

/** Sticky banner shown while the browser is offline (11 §1). */
export function OfflineBanner({ className }: { className?: string }) {
  const t = useT();
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className={cn('flex items-center justify-center gap-2 bg-ink-800 px-4 py-2 text-caption font-semibold text-white', className)}>
      <WifiOff aria-hidden className="size-4" />
      {t('system.offlineTitle')} — {t('common.reconnecting')}
    </div>
  );
}

export { StateLayout };
export { WifiOff as OfflineIcon };
