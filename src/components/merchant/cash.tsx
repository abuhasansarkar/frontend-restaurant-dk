'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Download, Lock, Plus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime, formatMoney, formatTime } from '@/lib/format';
import {
  ADJUST_REASON,
  adjustShift,
  differenceTone,
  needsNote,
  NOTE_MAX,
  reconcileShift,
  SHIFT_FILTERS,
  shiftState,
  shiftsKey,
  useShift,
  useShifts,
  type ShiftCash,
  type ShiftDetail,
  type ShiftFilter,
} from '@/lib/merchant/delivery';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { kroner, parseKroner } from '@/lib/merchant/money';
import { businessDay, refreshOrders, useRestaurantRoom } from '@/lib/merchant/orders';
import { downloadFile } from '@/lib/merchant/reports';
import { useHref, useLocale, useT } from '@/i18n/client';
import { DeliveryTabs } from './deliveries';

const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';
const CASH_ERRORS = {
  SHIFT_OPEN: 'merchant.cash.errors.SHIFT_OPEN',
  SHIFT_LOCKED: 'merchant.cash.errors.SHIFT_LOCKED',
  SHIFT_NOT_RECONCILED: 'merchant.cash.errors.SHIFT_NOT_RECONCILED',
} as const;

const TONE_TEXT = { success: 'text-success-ink', warning: 'text-warning-ink', danger: 'text-danger-ink', neutral: 'text-ink-600' } as const;

/** "+3,00 kr." / "−3,00 kr." / "0,00 kr." */
function signed(ore: number, locale: ReturnType<typeof useLocale>) {
  const abs = formatMoney(Math.abs(ore), locale);
  return ore > 0 ? `+${abs}` : ore < 0 ? `−${abs}` : abs;
}

function Difference({ ore, className }: { ore: number | null; className?: string }) {
  const locale = useLocale();
  if (ore === null) return <span className={cn('text-ink-600', className)}>—</span>;
  return <span className={cn('tnum font-semibold', TONE_TEXT[differenceTone(ore)], className)}>{signed(ore, locale)}</span>;
}

/** `/merchant/[rid]/deliveries/cash` (D10): count, explain, approve and lock each driver shift. */
export function CashPage() {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { rid, can } = useMerchant();
  useRestaurantRoom(rid);
  const [filter, setFilter] = useState<ShiftFilter>('to_reconcile');
  const [date, setDate] = useState(() => businessDay(0));
  const shifts = useShifts(rid, filter, date);
  const pending = useShifts(rid, 'to_reconcile', date);
  const shiftId = params.get('shift');
  const [exporting, setExporting] = useState(false);
  const dated = filter === 'all' || filter === 'reconciled';

  const openShift = (id: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (id) next.set('shift', id);
    else next.delete('shift');
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
  };

  async function exportCsv() {
    setExporting(true);
    try {
      await downloadFile(
        '/api/v1/merchant/restaurants/{restaurantId}/payments/export',
        { path: { restaurantId: rid }, query: { from: date, to: date } },
        `kasse-${date}.csv`,
      );
    } catch (e) {
      toast.error({ title: merchantErrorMessage(t, e) });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <PageHeader
          className="mb-0"
          title={t('nav.deliveries')}
          description={t('merchant.cash.intro')}
          actions={
            can('report.export') ? (
              <Button variant="outline" loading={exporting} onClick={() => void exportCsv()}>
                <Download aria-hidden className="size-4" />
                {t('merchant.cash.export')}
              </Button>
            ) : null
          }
        />
        <DeliveryTabs />
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <Field label={t('merchant.cash.date')} hint={dated ? undefined : t('merchant.cash.everyDay')} className="w-56">
          <Input type="date" value={date} max={businessDay(0)} disabled={!dated} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
        <Tabs value={filter} onValueChange={(v) => setFilter(v as ShiftFilter)}>
          <TabsList aria-label={t('merchant.cash.filter')}>
            {SHIFT_FILTERS.map((f) => (
              <TabsTrigger noPanel key={f} value={f}>
                {t(`merchant.cash.filters.${f}`)}
                {f === 'to_reconcile' && pending.data ? ` (${pending.data.length})` : ''}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {shifts.isPending ? (
        <Skeleton className="h-64 rounded-lg" />
      ) : shifts.isError ? (
        <ErrorState error={shifts.error} onRetry={() => void shifts.refetch()} className={card} />
      ) : shifts.data.length === 0 ? (
        filter === 'to_reconcile' ? (
          <EmptyState icon={<CircleCheck />} title={t('merchant.cash.allDone')} body={t('merchant.cash.allDoneBody')} className={card} />
        ) : (
          <EmptyState
            title={t('merchant.cash.none')}
            body={dated ? t('merchant.cash.noneOn', { date: formatDate(`${date}T12:00:00Z`, locale) }) : undefined}
            className={card}
          />
        )
      ) : (
        <section aria-labelledby="shift-list" className={card}>
          <h2 id="shift-list" className="sr-only">
            {t('merchant.cash.listTitle')}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-body">
              <thead className="text-caption text-ink-600">
                <tr className="border-b border-border-subtle">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {t('merchant.reports.driver')}
                  </th>
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    {t('merchant.cash.shift')}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    {t('merchant.cash.expected')}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    {t('merchant.cash.handedIn')}
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-semibold">
                    {t('merchant.cash.difference')}
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    {t('merchant.delivery.status')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {shifts.data.map((s) => (
                  <tr key={s.id}>
                    <th scope="row" className="py-2 pr-4">
                      <button
                        type="button"
                        onClick={() => openShift(s.id)}
                        className="min-h-11 text-left font-semibold text-ink-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
                      >
                        {s.driver.name ?? t('merchant.assign.unnamed')}
                      </button>
                    </th>
                    <td className="tnum py-2 pr-4 text-ink-800">
                      <ShiftTime shift={s} />
                    </td>
                    <td className="tnum py-2 pr-4 text-right">{formatMoney(s.cash.expectedOre, locale)}</td>
                    <td className="tnum py-2 pr-4 text-right">{s.cash.handedInOre === null ? '—' : formatMoney(s.cash.handedInOre, locale)}</td>
                    <td className="py-2 pr-4 text-right">
                      <Difference ore={s.cash.adjustedDifferenceOre ?? s.cash.differenceOre} />
                    </td>
                    <td className="py-2">
                      <span className="inline-flex flex-wrap items-center gap-1">
                        <StatusChip domain="shift" value={shiftState(s)} size="sm" />
                        {s.needsReview ? (
                          <Badge tone="warning" size="sm">
                            {t('merchant.cash.needsReview')}
                          </Badge>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Sheet open={!!shiftId} onOpenChange={(open) => !open && openShift(null)}>
        {shiftId ? <ShiftSheet shiftId={shiftId} /> : null}
      </Sheet>
    </div>
  );
}

function ShiftTime({ shift: s }: { shift: ShiftCash }) {
  const t = useT();
  const locale = useLocale();
  const sameDay = s.endedAt && businessDay(0, new Date(s.startedAt)) === businessDay(0, new Date(s.endedAt));
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <span>
        {formatDate(s.startedAt, locale)} {formatTime(s.startedAt, locale)}–
        {s.endedAt ? (sameDay ? formatTime(s.endedAt, locale).replace(/^kl\.\s*/, '') : formatDateTime(s.endedAt, locale)) : ''}
      </span>
      {s.endedBy === 'auto' || s.startedBy === 'auto' ? (
        <Badge tone="neutral" size="sm">
          {t('merchant.cash.auto')}
        </Badge>
      ) : null}
    </span>
  );
}

function ShiftSheet({ shiftId }: { shiftId: string }) {
  const t = useT();
  const { rid } = useMerchant();
  const shift = useShift(rid, shiftId);
  return (
    <SheetContent
      className="max-w-xl"
      title={shift.data ? (shift.data.driver.name ?? t('merchant.assign.unnamed')) : t('merchant.cash.shift')}
      description={shift.data ? <ShiftTime shift={shift.data} /> : undefined}
    >
      {shift.isPending ? (
        <Skeleton className="h-64" />
      ) : shift.isError ? (
        <ErrorState error={shift.error} onRetry={() => void shift.refetch()} />
      ) : (
        <ShiftDetailView shift={shift.data} />
      )}
    </SheetContent>
  );
}

function ShiftDetailView({ shift: s }: { shift: ShiftDetail }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const cashTx = s.transactions.filter((x) => x.type === 'cash_collection');
  const refunds = s.transactions.filter((x) => x.type === 'refund_offline');
  const adjustments = s.transactions.filter((x) => x.type === 'adjustment');
  const state = shiftState(s);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip domain="shift" value={state} />
        {s.needsReview ? <Badge tone="warning">{t('merchant.cash.needsReview')}</Badge> : null}
      </div>

      <section aria-labelledby="cash-collections" className="flex flex-col gap-2">
        <h3 id="cash-collections" className="font-bold text-ink-900">
          {t('merchant.cash.collections', { count: cashTx.length })}
        </h3>
        {cashTx.length === 0 ? (
          <p className="text-body text-ink-600">{t('merchant.cash.noCollections')}</p>
        ) : (
          <ul className="divide-y divide-border-subtle rounded-md border border-border-subtle">
            {cashTx.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 px-3 py-2 text-body">
                {x.order ? (
                  <Link href={href(`/merchant/${rid}/orders/${x.order.id}`)} className="tnum font-semibold text-brand-800 underline-offset-4 hover:underline">
                    {x.order.orderNumber ?? t('merchant.cash.order')}
                  </Link>
                ) : (
                  <span>{t('merchant.cash.order')}</span>
                )}
                <span className="tnum text-caption text-ink-600">{formatTime(x.createdAt, locale)}</span>
                <span className="tnum font-semibold text-ink-900">{formatMoney(x.amountOre, locale)}</span>
              </li>
            ))}
          </ul>
        )}
        {refunds.length ? (
          <p className="text-caption text-ink-700">
            {t('merchant.cash.refunds', {
              amount: formatMoney(
                refunds.reduce((n, x) => n + Math.abs(x.amountOre), 0),
                locale,
              ),
            })}
          </p>
        ) : null}
        {s.terminalOre ? <p className="text-caption text-ink-700">{t('merchant.cash.terminal', { amount: formatMoney(s.terminalOre, locale) })}</p> : null}
      </section>

      {state === 'reconciled' ? <Reconciled shift={s} adjustments={adjustments} canAdjust={can('cash.adjust')} /> : <ReconcileForm shift={s} />}
    </div>
  );
}

function ReconcileForm({ shift: s }: { shift: ShiftDetail }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = s.status === 'open';
  const handed = amount.trim() === '' ? null : parseKroner(amount);
  const diff = handed === null ? null : handed - s.cash.expectedOre;
  const noteMissing = diff !== null && needsNote(diff) && !note.trim();

  function review() {
    if (handed === null || handed < 0) return setError(t('merchant.cash.amountInvalid'));
    if (noteMissing) return;
    setError(null);
    setConfirming(true);
  }

  async function submit() {
    setBusy(true);
    try {
      await reconcileShift(rid, s.id, handed!, note.trim());
      toast.success({ title: t('merchant.cash.reconciledToast', { name: s.driver.name ?? t('merchant.assign.unnamed') }) });
      setConfirming(false);
    } catch (e) {
      setConfirming(false);
      setError(merchantErrorMessage(t, e, CASH_ERRORS));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: shiftsKey(rid) });
      refreshOrders(queryClient, rid);
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        review();
      }}
    >
      {open ? <Alert tone="info">{t('merchant.cash.stillOpen')}</Alert> : null}
      <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 text-body">
        <dt className="text-ink-800">{t('merchant.cash.expected')}</dt>
        <dd className="tnum text-right font-bold text-ink-900">{formatMoney(s.cash.expectedOre, locale)}</dd>
        <dt>
          <label htmlFor="handed-in" className="text-ink-800">
            {t('merchant.cash.handedInLong')}
          </label>
        </dt>
        <dd className="w-40 justify-self-end">
          <Input
            id="handed-in"
            inputMode="decimal"
            value={amount}
            disabled={open}
            placeholder={kroner(s.cash.expectedOre)}
            trailing="kr."
            className="text-right"
            onChange={(e) => setAmount(e.target.value)}
          />
        </dd>
        <dt className="text-ink-800">{t('merchant.cash.difference')}</dt>
        <dd className="text-right" aria-live="polite">
          <Difference ore={diff} />
        </dd>
      </dl>
      {diff !== null && diff !== 0 ? (
        <p className={cn('text-caption', TONE_TEXT[differenceTone(diff)])}>{needsNote(diff) ? t('merchant.cash.explain') : t('merchant.cash.rounding')}</p>
      ) : null}
      <Field label={t('merchant.cash.note')} required={diff !== null && needsNote(diff)} hint={t('merchant.cash.noteHint', { max: NOTE_MAX })}>
        <Textarea rows={3} maxLength={NOTE_MAX} value={note} disabled={open} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <FormError message={error} />
      <div className="sticky bottom-0 -mx-1 bg-surface px-1 py-2">
        <Button type="submit" className="w-full sm:w-auto" disabled={open || amount.trim() === '' || noteMissing}>
          <Lock aria-hidden className="size-4" />
          {t('merchant.cash.approve')}
        </Button>
        {noteMissing ? <p className="mt-2 text-caption text-warning-ink">{t('merchant.cash.noteRequired')}</p> : null}
      </div>

      <Dialog open={confirming} onOpenChange={(next) => !next && setConfirming(false)}>
        <DialogContent
          size="sm"
          title={t('merchant.cash.confirmTitle')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button loading={busy} onClick={() => void submit()}>
                {t('merchant.cash.approve')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">
            {t('merchant.cash.confirmBody', {
              handed: formatMoney(handed ?? 0, locale),
              expected: formatMoney(s.cash.expectedOre, locale),
              difference: signed(diff ?? 0, locale),
            })}
          </p>
        </DialogContent>
      </Dialog>
    </form>
  );
}

function Reconciled({ shift: s, adjustments, canAdjust }: { shift: ShiftDetail; adjustments: ShiftDetail['transactions']; canAdjust: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [adjusting, setAdjusting] = useState(false);
  return (
    <section aria-labelledby="reconciled" className="flex flex-col gap-4">
      <h3 id="reconciled" className="sr-only">
        {t('status.shift.reconciled')}
      </h3>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-body">
        <dt className="text-ink-800">{t('merchant.cash.expected')}</dt>
        <dd className="tnum text-right font-semibold text-ink-900">{formatMoney(s.cash.expectedOre, locale)}</dd>
        <dt className="text-ink-800">{t('merchant.cash.handedIn')}</dt>
        <dd className="tnum text-right font-semibold text-ink-900">{formatMoney(s.cash.handedInOre ?? 0, locale)}</dd>
        <dt className="text-ink-800">{t('merchant.cash.difference')}</dt>
        <dd className="text-right">
          <Difference ore={s.cash.differenceOre} />
        </dd>
        {adjustments.length ? (
          <>
            <dt className="text-ink-800">{t('merchant.cash.adjustedDifference')}</dt>
            <dd className="text-right">
              <Difference ore={s.cash.adjustedDifferenceOre} />
            </dd>
          </>
        ) : null}
      </dl>
      {s.note ? <p className="rounded-md bg-surface-sunken px-3 py-2 text-body text-ink-800">“{s.note}”</p> : null}
      <p className="inline-flex items-center gap-2 text-caption text-ink-700">
        <Lock aria-hidden className="size-4" />
        {t('merchant.cash.lockedAt', { time: s.reconciledAt ? formatDateTime(s.reconciledAt, locale) : '—' })}
      </p>

      <div className="flex flex-col gap-2 border-t border-border-subtle pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-bold text-ink-900">{t('merchant.cash.corrections')}</h3>
          {canAdjust ? (
            <Button size="sm" variant="outline" onClick={() => setAdjusting(true)}>
              <Plus aria-hidden className="size-4" />
              {t('merchant.cash.addCorrection')}
            </Button>
          ) : null}
        </div>
        {adjustments.length === 0 ? (
          <p className="text-body text-ink-600">{canAdjust ? t('merchant.cash.noCorrections') : t('merchant.cash.ownerCorrects')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {adjustments.map((x) => (
              <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-border-subtle px-3 py-2 text-body">
                <span className="tnum font-semibold text-ink-900">{signed(x.amountOre, locale)}</span>
                <span className="min-w-0 flex-1 text-ink-800">“{x.reason}”</span>
                <span className="text-caption text-ink-600">{formatDateTime(x.createdAt, locale)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {canAdjust ? <AdjustmentDialog shiftId={s.id} open={adjusting} onClose={() => setAdjusting(false)} /> : null}
    </section>
  );
}

function AdjustmentDialog({ shiftId, open, onClose }: { shiftId: string; open: boolean; onClose: () => void }) {
  const t = useT();
  const { rid } = useMerchant();
  const queryClient = useQueryClient();
  const [direction, setDirection] = useState<1 | -1>(1);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reset = () => {
    setDirection(1);
    setAmount('');
    setReason('');
    setError(null);
  };

  async function submit() {
    const ore = parseKroner(amount);
    if (!ore || ore <= 0) return setError(t('merchant.cash.amountInvalid'));
    if (reason.trim().length < ADJUST_REASON.min) return setError(t('merchant.cash.reasonLength', { min: ADJUST_REASON.min, max: ADJUST_REASON.max }));
    setBusy(true);
    setError(null);
    try {
      await adjustShift(rid, shiftId, direction * ore, reason.trim());
      toast.success({ title: t('merchant.cash.adjusted') });
      reset();
      onClose();
    } catch (e) {
      setError(merchantErrorMessage(t, e, CASH_ERRORS));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: shiftsKey(rid) });
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent
        size="sm"
        title={t('merchant.cash.adjustTitle')}
        description={t('merchant.cash.adjustBody')}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button loading={busy} onClick={() => void submit()}>
              {t('merchant.cash.saveCorrection')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <FormError message={error} />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-body font-semibold text-ink-900">{t('merchant.cash.direction')}</legend>
            {([1, -1] as const).map((d) => (
              <label
                key={d}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border-subtle px-3 has-checked:border-brand-600 has-checked:bg-brand-50"
              >
                <input type="radio" name="direction" checked={direction === d} onChange={() => setDirection(d)} className="size-4 accent-brand-700" />
                <span className="text-body text-ink-900">{t(d === 1 ? 'merchant.cash.more' : 'merchant.cash.less')}</span>
              </label>
            ))}
          </fieldset>
          <Field label={t('merchant.cash.amount')} required>
            <div className="w-40">
              <Input inputMode="decimal" value={amount} trailing="kr." className="text-right" onChange={(e) => setAmount(e.target.value)} />
            </div>
          </Field>
          <Field label={t('merchant.cash.reason')} required hint={t('merchant.cash.reasonLength', { min: ADJUST_REASON.min, max: ADJUST_REASON.max })}>
            <Textarea rows={2} maxLength={ADJUST_REASON.max} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}
