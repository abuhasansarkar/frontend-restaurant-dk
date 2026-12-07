'use client';

import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { useMerchant } from '@/components/shell/merchant-area';
import { isApiError } from '@/lib/api/errors';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import {
  CANCEL_REASONS,
  needsCounterPayment,
  REJECT_REASONS,
  refreshOrders,
  runOrderAction,
  useDrivers,
  type CancelReason,
  type MerchantOrder,
  type OrderAction,
  type RejectReason,
} from '@/lib/merchant/orders';
import { useLocale, useT } from '@/i18n/client';

export const PREP_CHOICES = [10, 15, 20, 25, 30, 45, 60];

type DialogKind = 'prep' | 'reject' | 'cancel' | 'pay' | 'assign' | 'refund' | null;

/** "134,50" / "134.50" / "134" → øre; null when it is not an amount. */
export function parseKroner(text: string): number | null {
  const clean = text
    .replace(/\s|kr\.?/gi, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

const kroner = (ore: number) => (ore / 100).toFixed(2).replace('.', ',');

/**
 * Every action an order's status allows (docs/frontend-ui-design/07 §2), as buttons plus the
 * dialogs they open. `layout="ticket"` is the compact set on the live board; `"bar"` is the full
 * set on the order detail.
 */
export function OrderActions({
  order: o,
  layout,
  defaultPrep,
  onDone,
}: {
  order: MerchantOrder;
  layout: 'ticket' | 'bar';
  defaultPrep: number;
  onDone?: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const big = layout === 'ticket' ? 'lg' : 'md';
  const isDelivery = o.fulfilment === 'delivery';
  const assignment = o.delivery && !['failed', 'unassigned', 'delivered'].includes(o.delivery.status) ? o.delivery : null;
  const canReassign = !!assignment && ['assigned', 'accepted'].includes(assignment.status);
  const payable = needsCounterPayment(o);
  const refundable = (o.payment?.amountPaidOre ?? 0) - (o.payment?.amountRefundedOre ?? 0);

  /** Runs an action; resolves to whether it worked (dialogs stay open on failure). */
  async function run(action: OrderAction, success: string, key: string = action.kind): Promise<boolean> {
    setBusy(key);
    try {
      await runOrderAction(rid, o, action);
      toast.success({ title: success });
      setDialog(null);
      onDone?.();
      return true;
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err) });
      if (isApiError(err) && err.status === 409) setDialog(null);
      return false;
    } finally {
      setBusy(null);
      refreshOrders(queryClient, rid);
    }
  }

  const buttons: ReactNode[] = [];
  const secondary: ReactNode[] = [];

  switch (o.status) {
    case 'placed':
      if (can('order.reject'))
        buttons.push(
          <Button key="reject" variant="outline" size={big} onClick={() => setDialog('reject')}>
            {t('merchant.actions.reject')}
          </Button>,
        );
      if (can('order.accept'))
        buttons.push(
          <span key="accept" className="inline-flex flex-1">
            <Button
              size={big}
              className="flex-1 rounded-r-none"
              loading={busy === 'accept'}
              onClick={() => run({ kind: 'accept', prepMinutes: defaultPrep }, t('merchant.actions.accepted', { number: o.orderNumber }))}
            >
              {t('merchant.actions.acceptWith', { minutes: defaultPrep })}
            </Button>
            <Button
              size={big}
              className="rounded-l-none border-l border-white/30 px-3"
              aria-label={t('merchant.actions.otherPrep')}
              onClick={() => setDialog('prep')}
            >
              <ChevronDown aria-hidden />
            </Button>
          </span>,
        );
      break;
    case 'accepted':
    case 'preparing':
      if (can('order.status.write')) {
        const to = o.status === 'accepted' ? 'preparing' : 'ready';
        buttons.push(
          <Button
            key="next"
            size={big}
            className="flex-1"
            loading={busy === 'status'}
            onClick={() => run({ kind: 'status', to }, t(`merchant.actions.done.${to}`, { number: o.orderNumber }))}
          >
            {t(`merchant.actions.to.${to}`)}
          </Button>,
        );
      }
      if (isDelivery && can('delivery.manage') && (!assignment || canReassign))
        (layout === 'ticket' && !assignment ? buttons : secondary).push(
          <Button key="assign" variant="outline" size={big} onClick={() => setDialog('assign')}>
            {assignment ? t('merchant.actions.changeDriver') : t('merchant.actions.assign')}
          </Button>,
        );
      if (can('order.cancel'))
        secondary.push(
          <Button key="cancel" variant="ghost" size={big} className="text-danger-ink" onClick={() => setDialog('cancel')}>
            {t('merchant.actions.cancel')}
          </Button>,
        );
      break;
    case 'ready':
      if (!isDelivery && can('order.handover')) {
        buttons.push(
          payable && can('order.payment.mark_paid') ? (
            <Button key="pay" size={big} className="flex-1" onClick={() => setDialog('pay')}>
              {t('merchant.actions.payAndHandOver')}
            </Button>
          ) : (
            <Button
              key="handover"
              size={big}
              className="flex-1"
              loading={busy === 'status'}
              onClick={() => run({ kind: 'status', to: 'picked_up' }, t('merchant.actions.done.picked_up', { number: o.orderNumber }))}
            >
              {t('merchant.actions.to.picked_up')}
            </Button>
          ),
        );
      }
      if (isDelivery && can('delivery.manage')) {
        if (!assignment)
          buttons.push(
            <Button key="assign" size={big} className="flex-1" onClick={() => setDialog('assign')}>
              {t('merchant.actions.assign')}
            </Button>,
          );
        else if (canReassign) {
          secondary.push(
            <Button key="assign" variant="outline" size={big} onClick={() => setDialog('assign')}>
              {t('merchant.actions.changeDriver')}
            </Button>,
            <Button
              key="unassign"
              variant="ghost"
              size={big}
              loading={busy === 'unassign'}
              onClick={() => run({ kind: 'unassign' }, t('merchant.actions.unassigned'))}
            >
              {t('merchant.actions.unassign')}
            </Button>,
          );
        }
      }
      break;
    case 'delivery_failed':
      if (can('delivery.resolve'))
        buttons.push(
          <Button key="retry" size={big} className="flex-1" loading={busy === 'retry'} onClick={() => run({ kind: 'retry' }, t('merchant.actions.retried'))}>
            {t('merchant.actions.retry')}
          </Button>,
          <Button key="close" variant="outline" size={big} loading={busy === 'close'} onClick={() => run({ kind: 'close' }, t('merchant.actions.closed'))}>
            {t('merchant.actions.closeFailed')}
          </Button>,
        );
      break;
  }

  if (layout === 'bar') {
    if (payable && o.status !== 'ready' && !['rejected', 'expired'].includes(o.status) && !o.status.startsWith('cancelled') && can('order.payment.mark_paid'))
      secondary.push(
        <Button key="markPaid" variant="outline" onClick={() => setDialog('pay')}>
          {t('merchant.actions.markPaid')}
        </Button>,
      );
    if (refundable > 0 && can('payment.manage'))
      secondary.push(
        <Button key="refund" variant="outline" onClick={() => setDialog('refund')}>
          {t('merchant.actions.refund')}
        </Button>,
      );
  }

  const all = layout === 'ticket' ? buttons : [...secondary, ...buttons];
  return (
    <>
      {all.length ? <div className={cn('flex flex-wrap gap-2', layout === 'bar' && 'justify-end [&>*]:flex-none')}>{all}</div> : null}

      <PrepDialog
        open={dialog === 'prep'}
        onClose={() => setDialog(null)}
        initial={defaultPrep}
        busy={busy === 'accept'}
        onPick={(minutes) => run({ kind: 'accept', prepMinutes: minutes }, t('merchant.actions.accepted', { number: o.orderNumber }))}
      />
      <ReasonDialog
        open={dialog === 'reject'}
        onClose={() => setDialog(null)}
        title={t('merchant.reject.title', { number: o.orderNumber })}
        body={t('merchant.reject.body')}
        reasons={REJECT_REASONS.map((r) => ({ value: r, label: t(`merchant.reject.reasons.${r}`) }))}
        confirm={t('merchant.actions.reject')}
        busy={busy === 'reject'}
        onConfirm={(reason, note) => run({ kind: 'reject', reason: reason as RejectReason, note }, t('merchant.actions.rejected', { number: o.orderNumber }))}
      />
      <ReasonDialog
        open={dialog === 'cancel'}
        onClose={() => setDialog(null)}
        title={t('merchant.cancel.title', { number: o.orderNumber })}
        body={t('merchant.cancel.body')}
        reasons={CANCEL_REASONS.map((r) => ({ value: r, label: t(`merchant.cancel.reasons.${r}`) }))}
        confirm={t('merchant.actions.cancel')}
        busy={busy === 'cancel'}
        onConfirm={(reason, note) => run({ kind: 'cancel', reason: reason as CancelReason, note }, t('merchant.actions.cancelled', { number: o.orderNumber }))}
      />
      <Sheet open={dialog === 'pay'} onOpenChange={(open) => !open && setDialog(null)}>
        {dialog === 'pay' ? (
          <MarkPaidSheet
            order={o}
            handOver={o.status === 'ready' && can('order.handover')}
            onDone={async (collections, handOver) => {
              setBusy('markPaid');
              try {
                const paid = await runOrderAction(rid, o, { kind: 'markPaid', collections });
                if (handOver) await runOrderAction(rid, { id: o.id, version: paid?.version ?? o.version }, { kind: 'status', to: 'picked_up' });
                toast.success({ title: handOver ? t('merchant.actions.done.picked_up', { number: o.orderNumber }) : t('merchant.pay.recorded') });
                setDialog(null);
                onDone?.();
              } catch (err) {
                toast.error({ title: merchantErrorMessage(t, err) });
              } finally {
                setBusy(null);
                refreshOrders(queryClient, rid);
              }
            }}
            busy={busy === 'markPaid'}
          />
        ) : null}
      </Sheet>
      <Sheet open={dialog === 'assign'} onOpenChange={(open) => !open && setDialog(null)}>
        {dialog === 'assign' ? (
          <AssignSheet
            rid={rid}
            current={assignment?.driver.userId ?? null}
            busy={busy === 'assign'}
            onPick={(driverUserId, name) => run({ kind: 'assign', driverUserId }, t('merchant.assign.done', { name, number: o.orderNumber }))}
          />
        ) : null}
      </Sheet>
      <RefundDialog
        open={dialog === 'refund'}
        onClose={() => setDialog(null)}
        max={refundable}
        busy={busy === 'refund'}
        onConfirm={(amountOre, reason) => run({ kind: 'refund', amountOre, reason }, t('merchant.refund.done', { amount: formatMoney(amountOre, locale) }))}
      />
    </>
  );
}

function PrepDialog({
  open,
  onClose,
  initial,
  busy,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  initial: number;
  busy: boolean;
  onPick: (minutes: number) => void;
}) {
  const t = useT();
  const choices = PREP_CHOICES.includes(initial) ? PREP_CHOICES : [...PREP_CHOICES, initial].sort((a, b) => a - b);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent size="sm" title={t('merchant.prep.title')} description={t('merchant.prep.body')}>
        <div role="group" aria-label={t('merchant.prep.title')} className="grid grid-cols-4 gap-2">
          {choices.map((m) => (
            <Button key={m} variant={m === initial ? 'primary' : 'outline'} size="lg" disabled={busy} onClick={() => onPick(m)}>
              {t('merchant.prep.minutes', { minutes: m })}
            </Button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReasonDialog({
  open,
  onClose,
  title,
  body,
  reasons,
  confirm,
  busy,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  reasons: { value: string; label: string }[];
  confirm: string;
  busy: boolean;
  onConfirm: (reason: string, note: string) => void;
}) {
  const t = useT();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const reset = () => {
    setReason('');
    setNote('');
    setError(null);
  };
  function submit() {
    if (!reason) return setError(t('merchant.reason.required'));
    if (reason === 'other' && !note.trim()) return setError(t('merchant.reason.noteRequired'));
    setError(null);
    onConfirm(reason, note.trim());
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
        title={title}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button variant="danger" loading={busy} onClick={submit}>
              {confirm}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-body text-ink-800">{body}</p>
          <FormError message={error} />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-body font-semibold text-ink-900">{t('merchant.reason.label')}</legend>
            {reasons.map((r) => (
              <label
                key={r.value}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border-subtle px-3 has-checked:border-brand-600 has-checked:bg-brand-50"
              >
                <input
                  type="radio"
                  name="reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                  className="size-4 accent-brand-700"
                />
                <span className="text-body text-ink-900">{r.label}</span>
              </label>
            ))}
          </fieldset>
          <Field label={t('merchant.reason.note')} hint={reason === 'other' ? t('merchant.reason.noteRequired') : undefined}>
            <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Part = { method: 'cash' | 'terminal'; amount: string; ref: string };

function MarkPaidSheet({
  order: o,
  handOver,
  busy,
  onDone,
}: {
  order: MerchantOrder;
  handOver: boolean;
  busy: boolean;
  onDone: (collections: { method: 'cash' | 'terminal'; amountOre: number; terminalRef?: string }[], handOver: boolean) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const due = (o.payment?.amountDueOre ?? o.totalOre) - (o.payment?.amountPaidOre ?? 0);
  const [parts, setParts] = useState<Part[]>([{ method: 'cash', amount: kroner(due), ref: '' }]);
  const [error, setError] = useState<string | null>(null);
  const amounts = parts.map((p) => parseKroner(p.amount));
  const received = amounts.reduce<number>((sum, a) => sum + (a ?? 0), 0);
  const difference = received - due;
  const update = (i: number, patch: Partial<Part>) => setParts((all) => all.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  function submit() {
    if (amounts.some((a) => a === null || a <= 0)) return setError(t('merchant.pay.amountInvalid'));
    if (received < due) return setError(t('merchant.pay.short', { amount: formatMoney(due - received, locale) }));
    setError(null);
    onDone(
      parts.map((p, i) => ({ method: p.method, amountOre: amounts[i]!, ...(p.method === 'terminal' && p.ref.trim() ? { terminalRef: p.ref.trim() } : {}) })),
      handOver,
    );
  }

  return (
    <SheetContent
      title={t('merchant.pay.title', { number: o.orderNumber })}
      footer={
        <Button block size="lg" loading={busy} onClick={submit}>
          {handOver ? t('merchant.actions.payAndHandOver') : t('merchant.pay.confirm')}
        </Button>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="tnum flex items-baseline justify-between rounded-md bg-surface-sunken p-4">
          <span className="text-body text-ink-800">{t('merchant.pay.due')}</span>
          <span className="text-h2 font-bold text-ink-900">{formatMoney(due, locale)}</span>
        </p>
        <FormError message={error} />
        {parts.map((p, i) => (
          <fieldset key={i} className="flex flex-col gap-3 rounded-md border border-border-subtle p-3">
            <legend className="px-1 text-caption font-semibold text-ink-600">
              {parts.length > 1 ? t('merchant.pay.part', { n: i + 1 }) : t('merchant.pay.payment')}
            </legend>
            <div role="radiogroup" aria-label={t('merchant.pay.method')} className="grid grid-cols-2 gap-2">
              {(['cash', 'terminal'] as const).map((m) => (
                <Button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={p.method === m}
                  variant={p.method === m ? 'dark' : 'outline'}
                  size="lg"
                  onClick={() => update(i, { method: m })}
                >
                  {t(`merchant.pay.methods.${m}`)}
                </Button>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <Field label={t('merchant.pay.received')} className="flex-1">
                <Input inputMode="decimal" value={p.amount} onChange={(e) => update(i, { amount: e.target.value })} />
              </Field>
              {parts.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={t('merchant.pay.removePart')}
                  onClick={() => setParts((all) => all.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </div>
            {p.method === 'terminal' ? (
              <Field label={t('merchant.pay.terminalRef')} optionalText={t('common.optional')}>
                <Input value={p.ref} maxLength={64} onChange={(e) => update(i, { ref: e.target.value })} />
              </Field>
            ) : null}
          </fieldset>
        ))}
        {parts.length < 4 ? (
          <Button
            type="button"
            variant="link"
            className="self-start"
            onClick={() => setParts((all) => [...all, { method: 'terminal', amount: kroner(Math.max(due - received, 0)), ref: '' }])}
          >
            <Plus aria-hidden />
            {t('merchant.pay.split')}
          </Button>
        ) : null}
        {difference > 0 ? <Alert tone="info">{t('merchant.pay.tip', { amount: formatMoney(difference, locale) })}</Alert> : null}
      </form>
    </SheetContent>
  );
}

function AssignSheet({
  rid,
  current,
  busy,
  onPick,
}: {
  rid: string;
  current: string | null;
  busy: boolean;
  onPick: (driverUserId: string, name: string) => void;
}) {
  const t = useT();
  const drivers = useDrivers(rid, true);
  const name = (d: { firstName: string | null; lastName: string | null }) =>
    [d.firstName, d.lastName].filter(Boolean).join(' ') || t('merchant.assign.unnamed');
  return (
    <SheetContent title={t('merchant.assign.title')} description={t('merchant.assign.body')}>
      {drivers.isPending ? (
        <Skeleton className="h-32" />
      ) : drivers.isError ? (
        <FormError message={merchantErrorMessage(t, drivers.error)} />
      ) : drivers.data.length === 0 ? (
        <p className="text-body text-ink-600">{t('merchant.assign.none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {drivers.data.map((d) => (
            <li key={d.userId}>
              <button
                type="button"
                disabled={busy || d.userId === current}
                onClick={() => onPick(d.userId, name(d))}
                className="flex min-h-14 w-full items-center gap-3 rounded-md border border-border-subtle px-4 text-left hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600 disabled:opacity-60"
              >
                <span className="flex-1">
                  <span className="block font-semibold text-ink-900">{name(d)}</span>
                  <span className="block text-caption text-ink-600">{t('merchant.assign.tasks', { count: d.activeTasks })}</span>
                </span>
                {d.userId === current ? (
                  <Badge tone="progress" size="sm">
                    {t('merchant.assign.current')}
                  </Badge>
                ) : d.onShift ? (
                  <Badge tone="success" size="sm">
                    {t('merchant.assign.onShift')}
                  </Badge>
                ) : (
                  <Badge tone="warning" size="sm">
                    <TriangleAlert aria-hidden className="size-3.5" />
                    {t('merchant.assign.offShift')}
                  </Badge>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </SheetContent>
  );
}

function RefundDialog({
  open,
  onClose,
  max,
  busy,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  max: number;
  busy: boolean;
  onConfirm: (amountOre: number, reason: string) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  function submit() {
    const ore = parseKroner(amount);
    if (!ore || ore <= 0) return setError(t('merchant.pay.amountInvalid'));
    if (ore > max) return setError(t('merchant.refund.tooMuch', { amount: formatMoney(max, locale) }));
    if (!reason.trim()) return setError(t('merchant.reason.required'));
    setError(null);
    onConfirm(ore, reason.trim());
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setAmount('');
          setReason('');
          setError(null);
          onClose();
        }
      }}
    >
      <DialogContent
        size="sm"
        title={t('merchant.refund.title')}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button loading={busy} onClick={submit}>
              {t('merchant.refund.confirm')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-body text-ink-800">{t('merchant.refund.body', { amount: formatMoney(max, locale) })}</p>
          <FormError message={error} />
          <Field label={t('merchant.refund.amount')}>
            <Input inputMode="decimal" value={amount} placeholder={kroner(max)} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label={t('merchant.refund.reason')}>
            <NativeSelect value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">{t('merchant.refund.choose')}</option>
              {(['wrong_item', 'missing_item', 'quality', 'late', 'other'] as const).map((r) => (
                <option key={r} value={t(`merchant.refund.reasons.${r}`)}>
                  {t(`merchant.refund.reasons.${r}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}
