'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Link2, Unlink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { useMerchant } from '@/components/shell/merchant-area';
import { api, type Schemas } from '@/lib/api/client';
import { cn } from '@/lib/cn';
import { formatDate, formatMoney, formatTime } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { dayStart, nextDay, ordersKey, reportDay } from '@/lib/merchant/orders';
import { useHref, useLocale, useT } from '@/i18n/client';
import { PaymentsFrame } from './payments';

type Tx = Schemas['TerminalTransaction'];
type Filter = 'open' | 'matched' | 'all';

const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';
const MATCH_ERRORS = {
  TERMINAL_TX_MATCHED: 'merchant.terminal.errors.matched',
  TERMINAL_TX_NOT_MATCHABLE: 'merchant.terminal.errors.notMatchable',
  PAYMENT_NOT_TERMINAL: 'merchant.terminal.errors.notTerminal',
  MATCH_EXCEEDS_TERMINAL_AMOUNT: 'merchant.terminal.errors.exceeds',
  TERMINAL_TX_NOT_MATCHED: 'merchant.terminal.errors.notMatched',
  NOT_FOUND: 'merchant.terminal.errors.notFound',
} as const;

const terminalKey = (rid: string) => ['merchant', rid, 'terminal'] as const;

/** Business days (YYYY-MM-DD), both inclusive; empty = open-ended. */
interface DayRange {
  from: string;
  to: string;
}

function useTransactions(rid: string, filter: Filter, days: DayRange = { from: '', to: '' }) {
  return useInfiniteQuery({
    queryKey: [...terminalKey(rid), filter, days.from, days.to],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      (
        await api.GET('/api/v1/merchant/restaurants/{restaurantId}/terminal-transactions', {
          params: {
            path: { restaurantId: rid },
            query: {
              ...(filter === 'all' ? {} : { matched: String(filter === 'matched') }),
              ...(days.from ? { from: dayStart(days.from) } : {}),
              ...(days.to ? { to: dayStart(nextDay(days.to)) } : {}),
              ...(pageParam ? { cursor: pageParam } : {}),
            },
          },
        })
      ).data!,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // No socket event for new transactions: poll (P06 §6).
    refetchInterval: 60_000,
  });
}

/** The order with this number placed on the transaction's business day (or the day before), for a manual match. */
async function findOrder(rid: string, number: string, at: string) {
  const before = reportDay(-1, new Date(at));
  const wanted = number.trim().toUpperCase();
  for (const status of ['completed', 'active'] as const) {
    const query = status === 'completed' ? { status, from: dayStart(before), to: dayStart(reportDay(1, new Date(at))) } : { status };
    const list = (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/orders', { params: { path: { restaurantId: rid }, query } })).data!;
    const hit = list.items.find((o) => o.orderNumber.toUpperCase() === wanted);
    if (hit) return hit;
  }
  return null;
}

/** `/merchant/[rid]/payments/terminal` (P06): match card-terminal transactions to orders. */
export function TerminalPage() {
  const t = useT();
  const { rid } = useMerchant();
  const [filter, setFilter] = useState<Filter>('open');
  const [terminal, setTerminal] = useState('');
  const [matching, setMatching] = useState<Tx | null>(null);
  const [unmatching, setUnmatching] = useState<Tx | null>(null);
  const [days, setDays] = useState<DayRange>({ from: '', to: '' });
  const badRange = !!days.from && !!days.to && days.from > days.to;
  const list = useTransactions(rid, filter, badRange ? { from: '', to: '' } : days);
  const open = useTransactions(rid, 'open');

  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const terminals = [...new Set(items.map((x) => x.terminalId))];
  const shown = terminal ? items.filter((x) => x.terminalId === terminal) : items;
  const openCount = open.data ? open.data.pages[0]!.items.length : null;
  const openMore = !!open.data?.pages[0]?.nextCursor;

  return (
    <PaymentsFrame>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
            <TabsList aria-label={t('merchant.terminal.title')}>
              <TabsTrigger noPanel value="open">
                {t('merchant.terminal.open')}
                {openCount ? ` (${openCount}${openMore ? '+' : ''})` : ''}
              </TabsTrigger>
              <TabsTrigger noPanel value="matched">
                {t('merchant.terminal.matched')}
              </TabsTrigger>
              <TabsTrigger noPanel value="all">
                {t('merchant.terminal.all')}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t('merchant.terminal.from')} className="w-44" error={badRange ? t('merchant.terminal.badRange') : undefined}>
              <Input type="date" value={days.from} max={days.to || undefined} onChange={(e) => setDays((d) => ({ ...d, from: e.target.value }))} />
            </Field>
            <Field label={t('merchant.terminal.to')} className="w-44">
              <Input type="date" value={days.to} min={days.from || undefined} onChange={(e) => setDays((d) => ({ ...d, to: e.target.value }))} />
            </Field>
            {days.from || days.to ? (
              <Button variant="ghost" onClick={() => setDays({ from: '', to: '' })}>
                {t('merchant.terminal.clearDates')}
              </Button>
            ) : null}
            {terminals.length > 1 ? (
              <Field label={t('merchant.terminal.terminal')} className="w-56">
                <NativeSelect value={terminal} onChange={(e) => setTerminal(e.target.value)}>
                  <option value="">{t('merchant.terminal.allTerminals')}</option>
                  {terminals.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            ) : null}
          </div>
        </div>
        <p className="text-caption text-ink-600">{t('merchant.terminal.intro')}</p>

        {list.isPending ? (
          <Skeleton className="h-48 rounded-lg" />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} className={card} />
        ) : shown.length === 0 ? (
          filter === 'open' ? (
            <EmptyState icon={<CheckCircle2 />} title={t('merchant.terminal.allDoneTitle')} body={t('merchant.terminal.allDoneBody')} className={card} />
          ) : (
            <EmptyState icon={<CreditCard />} title={t('merchant.terminal.noneTitle')} body={t('merchant.terminal.noneBody')} className={card} />
          )
        ) : (
          <ul className={cn(card, 'divide-y divide-border-subtle p-0')}>
            {shown.map((tx) => (
              <TxRow key={tx.id} tx={tx} onMatch={() => setMatching(tx)} onUnmatch={() => setUnmatching(tx)} />
            ))}
          </ul>
        )}
        {list.hasNextPage ? (
          <Button variant="outline" className="self-center" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
            {t('merchant.terminal.more')}
          </Button>
        ) : null}
      </div>
      <MatchSheet tx={matching} onClose={() => setMatching(null)} />
      <UnmatchDialog tx={unmatching} onClose={() => setUnmatching(null)} />
    </PaymentsFrame>
  );
}

function useRefreshTerminal() {
  const queryClient = useQueryClient();
  const { rid } = useMerchant();
  return () => {
    void queryClient.invalidateQueries({ queryKey: terminalKey(rid) });
    void queryClient.invalidateQueries({ queryKey: ordersKey(rid) });
    void queryClient.invalidateQueries({ queryKey: ['merchant', rid, 'payments'] });
  };
}

function TxRow({ tx, onMatch, onUnmatch }: { tx: Tx; onMatch: () => void; onUnmatch: () => void }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid } = useMerchant();
  const refresh = useRefreshTerminal();
  const [busy, setBusy] = useState(false);
  const best = tx.suggestions?.[0];

  async function quickMatch(paymentId: string, number: string) {
    setBusy(true);
    try {
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/terminal-transactions/{txId}/match', {
        params: { path: { restaurantId: rid, txId: tx.id } },
        body: { paymentId },
      });
      toast.success({ title: t('merchant.terminal.matchedTo', { number }) });
      refresh();
    } catch (e) {
      toast.error({ title: merchantErrorMessage(t, e, MATCH_ERRORS) });
      refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="tnum text-body-lg font-bold text-ink-900">{formatMoney(tx.amountOre, locale)}</span>
          <span className="tnum text-body text-ink-700">
            {formatDate(tx.occurredAt, locale)} · {formatTime(tx.occurredAt, locale)}
          </span>
          {tx.status !== 'approved' ? (
            <Badge tone={tx.status === 'declined' ? 'danger' : 'warning'} size="sm">
              {t(`merchant.terminal.status.${tx.status}`)}
            </Badge>
          ) : null}
        </p>
        <p className="text-caption text-ink-600">
          {t(`merchant.terminal.method.${tx.method}`)}
          {tx.maskedPan ? ` · ${tx.maskedPan}` : ''} · {t('merchant.terminal.ref')} {tx.reference ?? '—'} · {tx.terminalId}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 lg:justify-end">
        {tx.match ? (
          <>
            <span className="inline-flex items-center gap-1 text-body text-success-ink">
              <CheckCircle2 aria-hidden className="size-4" />
              <Link href={href(`/merchant/${rid}/orders/${tx.match.orderId}`)} className="font-semibold underline-offset-4 hover:underline">
                {tx.match.orderNumber}
              </Link>
              <span className="text-caption text-ink-600">({t(`merchant.terminal.how.${tx.match.type}`)})</span>
            </span>
            <Button variant="ghost" size="sm" onClick={onUnmatch}>
              <Unlink aria-hidden className="size-4" />
              {t('merchant.terminal.unmatch')}
            </Button>
          </>
        ) : tx.status === 'approved' ? (
          <>
            {best ? (
              <Button size="sm" loading={busy} onClick={() => void quickMatch(best.paymentId, best.orderNumber)}>
                <Link2 aria-hidden className="size-4" />
                {t('merchant.terminal.matchTo', { number: best.orderNumber })}
              </Button>
            ) : (
              <span className="text-caption text-ink-600">{t('merchant.terminal.noSuggestion')}</span>
            )}
            <Button variant="outline" size="sm" onClick={onMatch}>
              {t('merchant.terminal.findOrder')}
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}

function MatchSheet({ tx, onClose }: { tx: Tx | null; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const refresh = useRefreshTerminal();
  const [choice, setChoice] = useState('');
  const [number, setNumber] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const suggestions = tx?.suggestions ?? [];

  function close() {
    setChoice('');
    setNumber('');
    setError(null);
    onClose();
  }

  async function submit() {
    if (!tx) return;
    setBusy(true);
    setError(null);
    try {
      let body: { paymentId: string } | { orderId: string };
      let label: string;
      const picked = suggestions.find((s) => s.paymentId === choice);
      if (picked) {
        body = { paymentId: picked.paymentId };
        label = picked.orderNumber;
      } else {
        if (!number.trim()) return setError(t('merchant.terminal.chooseOrder'));
        const order = await findOrder(rid, number, tx.occurredAt);
        if (!order) return setError(t('merchant.terminal.orderNotFound', { number: number.trim() }));
        body = { orderId: order.id };
        label = order.orderNumber;
      }
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/terminal-transactions/{txId}/match', {
        params: { path: { restaurantId: rid, txId: tx.id } },
        body,
      });
      toast.success({ title: t('merchant.terminal.matchedTo', { number: label }) });
      refresh();
      close();
    } catch (e) {
      setError(merchantErrorMessage(t, e, MATCH_ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={!!tx} onOpenChange={(o) => !o && close()}>
      <SheetContent
        title={t('merchant.terminal.matchTitle')}
        description={
          tx ? `${formatMoney(tx.amountOre, locale)} · ${formatTime(tx.occurredAt, locale)} · ${t('merchant.terminal.ref')} ${tx.reference ?? '—'}` : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button loading={busy} onClick={() => void submit()}>
              {t('merchant.terminal.match')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <FormError message={error} />
          {suggestions.length > 0 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 font-semibold text-ink-900">{t('merchant.terminal.suggestions')}</legend>
              {suggestions.map((s) => (
                <label
                  key={s.paymentId}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-border-subtle px-3 has-checked:border-brand-600 has-checked:bg-brand-50"
                >
                  <input
                    type="radio"
                    name="suggestion"
                    checked={choice === s.paymentId}
                    onChange={() => setChoice(s.paymentId)}
                    className="size-4 accent-brand-700"
                  />
                  <span className="tnum text-body text-ink-900">
                    <strong>{s.orderNumber}</strong> · {t('merchant.terminal.openAmount', { amount: formatMoney(s.openOre, locale) })} ·{' '}
                    {formatTime(s.recordedAt, locale)}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p className="text-body text-ink-700">{t('merchant.terminal.noSuggestionLong')}</p>
          )}
          <Field label={t('merchant.terminal.orderNumber')} hint={t('merchant.terminal.orderNumberHint')}>
            <Input
              value={number}
              placeholder="DP-1043"
              onChange={(e) => {
                setNumber(e.target.value);
                if (e.target.value) setChoice('');
              }}
            />
          </Field>
          <p className="text-caption text-ink-600">{t('merchant.terminal.splitNote')}</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function UnmatchDialog({ tx, onClose }: { tx: Tx | null; onClose: () => void }) {
  const t = useT();
  const { rid } = useMerchant();
  const refresh = useRefreshTerminal();
  const [busy, setBusy] = useState(false);

  async function unmatch() {
    if (!tx) return;
    setBusy(true);
    try {
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/terminal-transactions/{txId}/unmatch', {
        params: { path: { restaurantId: rid, txId: tx.id } },
      });
      toast.success({ title: t('merchant.terminal.unmatched') });
      refresh();
      onClose();
    } catch (e) {
      toast.error({ title: merchantErrorMessage(t, e, MATCH_ERRORS) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!tx} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        size="sm"
        title={t('merchant.terminal.unmatchTitle', { number: tx?.match?.orderNumber ?? '' })}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button variant="danger" loading={busy} onClick={() => void unmatch()}>
              {t('merchant.terminal.unmatch')}
            </Button>
          </>
        }
      >
        <p className="text-body text-ink-800">{t('merchant.terminal.unmatchBody')}</p>
      </DialogContent>
    </Dialog>
  );
}
