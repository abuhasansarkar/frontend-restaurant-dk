'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { ErrorState } from '@/components/ui/states';
import { FormError } from '@/components/auth/form-error';
import { api, type Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { getSocket } from '@/lib/realtime';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { useLocale, useT } from '@/i18n/client';

type Conversation = Schemas['OrderConversation'];

/** Mirrors the backend: ORDER_MESSAGE_MAX and ORDER_CHAT_OPEN_HOURS. */
export const MESSAGE_MAX = 1000;
export const CHAT_OPEN_HOURS = 24;

/**
 * F38: messages between the customer (or guest) and the restaurant about one order. The same panel
 * on both sides; `restaurantId` makes it the staff's side.
 */
export function OrderChatButton({
  orderId,
  restaurantId,
  title,
  unread,
  onRead,
  size,
  variant = 'outline',
}: {
  orderId: string;
  /** Set in the back office. */
  restaurantId?: string;
  /** Who you write with, e.g. the restaurant's name. */
  title: string;
  unread: number;
  /** The unread messages were just shown. */
  onRead?: () => void;
  size?: 'sm' | 'md';
  variant?: 'outline' | 'secondary';
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) onRead?.();
      }}
    >
      <Button variant={unread ? 'primary' : variant} size={size} onClick={() => setOpen(true)}>
        <MessageCircle aria-hidden />
        {t('chat.open')}
        {unread ? (
          <span className="tnum ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-white px-1.5 text-caption font-bold text-ink-900">
            {unread}
            <span className="sr-only"> {t('chat.unread')}</span>
          </span>
        ) : null}
      </Button>
      {open ? <ChatPanel orderId={orderId} restaurantId={restaurantId} title={title} /> : null}
    </Sheet>
  );
}

function useConversation(orderId: string, restaurantId?: string) {
  const queryClient = useQueryClient();
  const queryKey = ['order-chat', restaurantId ?? null, orderId];
  const query = useQuery({
    queryKey,
    queryFn: async () =>
      (restaurantId
        ? (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/messages', { params: { path: { restaurantId, orderId } } })).data
        : (await api.GET('/api/v1/orders/{orderId}/messages', { params: { path: { orderId } } })).data) as Conversation,
    // The live event is quicker; this covers a lost connection.
    refetchInterval: (q) => (q.state.data?.open === false ? false : 15_000),
    staleTime: 0,
  });
  const { refetch } = query;
  useEffect(() => {
    const socket = getSocket();
    const onMessage = (event: { orderId?: string } | undefined) => {
      if (event?.orderId === orderId) void refetch();
    };
    socket.on('order.message', onMessage);
    return () => {
      socket.off('order.message', onMessage);
    };
  }, [orderId, refetch]);
  const send = useMutation({
    mutationFn: async (text: string) =>
      (restaurantId
        ? (
            await api.POST('/api/v1/merchant/restaurants/{restaurantId}/orders/{orderId}/messages', {
              params: { path: { restaurantId, orderId } },
              body: { text },
            })
          ).data
        : (await api.POST('/api/v1/orders/{orderId}/messages', { params: { path: { orderId } }, body: { text } })).data) as Conversation,
    onSuccess: (data) => queryClient.setQueryData(queryKey, data),
  });
  return { query, send };
}

function ChatPanel({ orderId, restaurantId, title }: { orderId: string; restaurantId?: string; title: string }) {
  const t = useT();
  const locale = useLocale();
  const { query, send } = useConversation(orderId, restaurantId);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const me = restaurantId ? 'restaurant' : 'customer';
  const count = query.data?.items.length ?? 0;

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [count]);

  async function submit() {
    const value = text.trim();
    if (!value || send.isPending) return;
    setError(null);
    try {
      await send.mutateAsync(value);
      setText('');
    } catch (err) {
      if (isApiError(err) && err.code === 'ORDER_CHAT_CLOSED') void query.refetch();
      setError(
        isApiError(err) && err.code === 'ORDER_CHAT_CLOSED'
          ? t('chat.closed', { hours: CHAT_OPEN_HOURS })
          : isApiError(err) && err.status === 429
            ? t('auth.errors.rateLimitedNoTime')
            : t('auth.errors.generic'),
      );
    }
  }

  return (
    <SheetContent
      title={title}
      description={restaurantId ? t('chat.staffHint') : t('chat.customerHint')}
      footer={
        query.data?.open ? (
          <form
            className="flex w-full flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <FormError message={error} />
            <div className="flex items-end gap-2">
              <label className="flex-1">
                <span className="sr-only">{t('chat.message')}</span>
                <Textarea
                  rows={2}
                  maxLength={MESSAGE_MAX}
                  value={text}
                  placeholder={t('chat.placeholder')}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter sends, Shift+Enter is a new line.
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void submit();
                    }
                  }}
                />
              </label>
              <Button type="submit" loading={send.isPending} disabled={!text.trim()}>
                <Send aria-hidden />
                {t('chat.send')}
              </Button>
            </div>
          </form>
        ) : undefined
      }
    >
      {query.isPending ? (
        <div className="flex justify-center py-10">
          <Spinner label={t('common.loading')} className="size-8 text-brand-700" />
        </div>
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          {count === 0 ? <p className="py-10 text-center text-body text-ink-600">{query.data.open ? t('chat.empty') : t('chat.emptyClosed')}</p> : null}
          <ol aria-label={t('chat.open')} aria-live="polite" className="flex flex-col gap-3">
            {query.data.items.map((m) => {
              const mine = m.from === me;
              return (
                <li key={m.id} className={cn('flex max-w-[85%] flex-col gap-0.5', mine ? 'items-end self-end' : 'items-start self-start')}>
                  <p
                    className={cn(
                      'rounded-lg px-3 py-2 text-body break-words whitespace-pre-wrap',
                      mine ? 'bg-brand-700 text-white' : 'bg-surface-sunken text-ink-900',
                    )}
                  >
                    <span className="sr-only">{mine ? t('chat.you') : m.from === 'customer' ? t('chat.customer') : t('chat.restaurant')}: </span>
                    {m.text}
                  </p>
                  <p className="tnum text-caption text-ink-600">
                    {formatDateTime(m.sentAt, locale)}
                    {mine && m.readAt ? ` · ${t('chat.read')}` : ''}
                  </p>
                </li>
              );
            })}
          </ol>
          {!query.data.open ? <p className="mt-6 text-center text-caption text-ink-600">{t('chat.closed', { hours: CHAT_OPEN_HOURS })}</p> : null}
          <div ref={end} />
        </>
      )}
    </SheetContent>
  );
}
