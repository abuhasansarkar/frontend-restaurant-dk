'use client';

import Link from 'next/link';
import type { InAppNotification } from '@/lib/customer/account';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';

/** Keep only links into this site; the API sends paths such as /orders/<id>. */
function internalPath(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url, 'http://local.invalid');
    return parsed.origin === 'http://local.invalid' || parsed.origin === window.location.origin ? parsed.pathname + parsed.search : null;
  } catch {
    return null;
  }
}

/** One in-app message (C16 list and the shell's notification panel); opening it marks it read. */
export function NotificationRow({ notification: n, onOpen }: { notification: InAppNotification; onOpen: () => void }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const path = internalPath(n.url);
  const body = (
    <>
      <span aria-hidden className={cn('mt-2 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-brand-600')} />
      <span className="min-w-0 flex-1">
        <span className={cn('block text-body text-ink-900', !n.readAt && 'font-semibold')}>
          {!n.readAt ? <span className="sr-only">{t('customer.notifications.unreadDot')}: </span> : null}
          {n.title}
        </span>
        <span className="block text-caption text-ink-600">{n.body}</span>
      </span>
      <time dateTime={n.createdAt} className="shrink-0 text-caption text-ink-500">
        {formatDateTime(n.createdAt, locale)}
      </time>
    </>
  );
  const classes = 'flex items-start gap-3 px-4 py-3';
  return (
    <li>
      {path ? (
        <Link
          href={href(path)}
          onClick={onOpen}
          className={cn(classes, 'hover:bg-surface-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600')}
        >
          {body}
        </Link>
      ) : (
        <div className={classes} onMouseEnter={onOpen}>
          {body}
        </div>
      )}
    </li>
  );
}
