'use client';

import Link from 'next/link';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { useConsents, useMarkRead, useNotifications, useSetConsents, type InAppNotification } from '@/lib/customer/account';
import { customerErrorMessage } from '@/lib/customer/errors';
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

/** C16 — in-app messages and notification settings. */
export function NotificationsView() {
  const t = useT();
  const notifications = useNotifications();
  const markRead = useMarkRead();
  const items = notifications.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = notifications.data?.pages[0]?.unread ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h1 font-bold text-ink-900">{t('customer.notifications.title')}</h1>
          {unread ? <p className="text-body text-ink-600">{t('customer.notifications.unread', { count: unread })}</p> : null}
        </div>
        {unread ? (
          <Button variant="outline" loading={markRead.isPending} onClick={() => markRead.mutate({ all: true })}>
            {t('customer.notifications.markAll')}
          </Button>
        ) : null}
      </div>

      {notifications.isPending ? (
        <Skeleton className="h-40 rounded-lg" />
      ) : notifications.isError ? (
        <ErrorState error={notifications.error} onRetry={() => notifications.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={<Bell />} title={t('customer.notifications.emptyTitle')} body={t('customer.notifications.emptyBody')} />
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface shadow-e1">
          {items.map((n) => (
            <NotificationRow key={n.id} notification={n} onOpen={() => !n.readAt && markRead.mutate({ ids: [n.id] })} />
          ))}
        </ul>
      )}
      {notifications.hasNextPage ? (
        <Button variant="outline" className="self-center" loading={notifications.isFetchingNextPage} onClick={() => notifications.fetchNextPage()}>
          {t('customer.history.loadMore')}
        </Button>
      ) : null}

      <Settings />
    </div>
  );
}

function NotificationRow({ notification: n, onOpen }: { notification: InAppNotification; onOpen: () => void }) {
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

function Settings() {
  const t = useT();
  const consents = useConsents();
  const setConsents = useSetConsents();
  const marketing = consents.data?.find((c) => c.type === 'marketing')?.granted ?? false;

  return (
    <section aria-labelledby="settings-title" className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <h2 id="settings-title" className="text-h3 font-bold text-ink-900">
        {t('customer.notifications.settings')}
      </h2>
      {consents.isPending ? (
        <Skeleton className="h-10" />
      ) : (
        <Switch
          label={t('customer.notifications.marketing')}
          description={t('customer.notifications.marketingBody')}
          checked={marketing}
          disabled={setConsents.isPending || consents.isError}
          onCheckedChange={(checked) =>
            setConsents.mutate(
              { marketing: checked },
              {
                onSuccess: () => toast.success({ title: t('customer.privacy.saved') }),
                onError: (err) => toast.error({ title: customerErrorMessage(t, err) }),
              },
            )
          }
        />
      )}
      <div>
        <p className="text-body text-ink-900">{t('customer.notifications.orderUpdates')}</p>
        <p className="text-caption text-ink-600">{t('customer.notifications.orderUpdatesBody')}</p>
      </div>
      <div>
        <p className="text-body text-ink-900">{t('customer.notifications.push')}</p>
        <p className="text-caption text-ink-600">{t('customer.notifications.pushSoon')}</p>
      </div>
    </section>
  );
}
