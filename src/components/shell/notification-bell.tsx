'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { SheetContent, Sheet } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { NOTIFICATIONS_KEY, useMarkRead, useNotifications } from '@/lib/customer/account';
import { getSocket, useSocketConnected } from '@/lib/realtime';
import { useT } from '@/i18n/client';
import { NotificationRow } from './notification-row';

/** Top-bar bell for the merchant and admin shells (02 §3.1): unread count and a side panel of in-app messages. */
export function NotificationBell() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const connected = useSocketConnected();
  // Live: the server pushes `notification.created` to the personal room it joins on connect.
  // Poll only while the socket is down.
  const notifications = useNotifications(true, connected ? undefined : 60_000);
  useEffect(() => {
    const socket = getSocket();
    const refresh = () => void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
    socket.on('notification.created', refresh);
    socket.on('connect', refresh);
    return () => {
      socket.off('notification.created', refresh);
      socket.off('connect', refresh);
    };
  }, [queryClient]);
  const markRead = useMarkRead();
  const items = notifications.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = notifications.data?.pages[0]?.unread ?? 0;
  const label = unread ? t('shell.notifications.labelUnread', { count: unread }) : t('common.notifications');

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <span className="relative inline-flex">
        <IconButton label={label} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
          <Bell />
        </IconButton>
        {unread ? (
          <span
            aria-hidden
            className="pointer-events-none absolute top-1 right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[0.6875rem] leading-none font-bold text-white"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </span>
      <SheetContent title={t('common.notifications')} className="w-full max-w-md">
        <div className="-mx-5 flex flex-col gap-3">
          {unread ? (
            <Button size="sm" variant="outline" className="mx-5 self-start" loading={markRead.isPending} onClick={() => markRead.mutate({ all: true })}>
              {t('customer.notifications.markAll')}
            </Button>
          ) : null}
          {notifications.isPending ? (
            <Skeleton className="mx-5 h-40 rounded-lg" />
          ) : notifications.isError ? (
            <ErrorState error={notifications.error} onRetry={() => void notifications.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState icon={<Bell />} title={t('customer.notifications.emptyTitle')} body={t('shell.notifications.emptyBody')} />
          ) : (
            <ul className="flex flex-col divide-y divide-border-subtle border-y border-border-subtle">
              {items.map((n) => (
                <NotificationRow
                  key={n.id}
                  notification={n}
                  onOpen={() => {
                    if (!n.readAt) markRead.mutate({ ids: [n.id] });
                    if (n.url) setOpen(false);
                  }}
                />
              ))}
            </ul>
          )}
          {notifications.hasNextPage ? (
            <Button variant="outline" className="self-center" loading={notifications.isFetchingNextPage} onClick={() => void notifications.fetchNextPage()}>
              {t('customer.history.loadMore')}
            </Button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
