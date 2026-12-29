'use client';

import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { useMerchant } from '@/components/shell/merchant-area';
import { isApiError } from '@/lib/api/errors';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { sortDrivers } from '@/lib/merchant/delivery';
import { kroner, parseKroner } from '@/lib/merchant/money';
import {
  CANCEL_REASONS,
  needsCounterPayment,
  REFUND_METHODS,
  REJECT_REASONS,
  refreshOrders,
  runOrderAction,
  useDrivers,
  type CancelReason,
  type MerchantOrder,
  type OrderAction,
  type RefundMethod,
  type RejectReason,
} from '@/lib/merchant/orders';
import { autoPrintOn } from '@/lib/merchant/device-settings';
import { useLocale, useT } from '@/i18n/client';
import { canChangeOrder, OrderChangeSheet } from './order-change';
import { usePrintOrder } from './print';

export const PREP_CHOICES = [10, 15, 20, 25, 30, 45, 60];

type DialogKind = 'change' | 'id' | 'prep' | 'reject' | 'cancel' | 'pay' | 'assign' | 'refund' | null;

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
  // F37: a 16+/18+ order is handed over after an ID check; the pay sheet follows it.
  const [idChecked, setIdChecked] = useState(false);
  const needsId = !!o.minAge && !idChecked;
  const print = usePrintOrder();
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
      if (action.kind === 'accept' && autoPrintOn()) print(o.id, 'kitchen', true);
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

  const handOver = () =>
    run({ kind: 'status', to: 'picked_up', idChecked: !!o.minAge }, t('merchant.actions.done.picked_up', { number: o.orderNumber }), 'status');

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
            <Button key="pay" size={big} className="min-w-0 flex-1 px-3 leading-tight whitespace-normal" onClick={() => setDialog(needsId ? 'id' : 'pay')}>
              {t('merchant.actions.payAndHandOver')}
            </Button>
          ) : (
            <Button key="handover" size={big} className="flex-1" loading={busy === 'status'} onClick={() => (needsId ? setDialog('id') : void handOver())}>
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
    if (can('order.change') && canChangeOrder(o))
      secondary.push(
        <Button key="change" variant="outline" onClick={() => setDialog('change')}>
          {t('merchant.change.open')}
        </Button>,
      );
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

      <Dialog open={dialog === 'id'} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent
          size="sm"
          title={t('merchant.idCheck.title', { age: o.minAge ?? 18 })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button
                loading={busy === 'status'}
                onClick={() => {
                  setIdChecked(true);
                  if (payable && can('order.payment.mark_paid')) setDialog('pay');
                  else void handOver();
                }}
              >
                {t('merchant.idCheck.confirm')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.idCheck.body', { age: o.minAge ?? 18 })}</p>
        </DialogContent>
      </Dialog>
      <Sheet open={dialog === 'change'} onOpenChange={(open) => !open && setDialog(null)}>
        {dialog === 'change' ? (
          <OrderChangeSheet
            order={o}
            onDone={() => {
              setDialog(null);
              onDone?.();
            }}
          />
        ) : null}
      </Sheet>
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
                if (handOver)
                  await runOrderAction(rid, { id: o.id, version: paid?.version ?? o.version }, { kind: 'status', to: 'picked_up', idChecked: !!o.minAge });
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
        order={o}
        max={refundable}
        busy={busy === 'refund'}
        onConfirm={(amountOre, reason, method) =>
          run({ kind: 'refund', amountOre, reason, method }, t('merchant.refund.done', { amount: formatMoney(amountOre, locale) }))
        }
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

/** Pick a driver: on shift first, then the least busy. Off-shift drivers can still be picked (warning). */
export function AssignSheet({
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
          {sortDrivers(drivers.data).map((d) => (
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

const REFUND_REASONS = ['wrong_item', 'missing_item', 'quality', 'late', 'other'] as const;
const REFUND_TEXT_MAX = 300;

/**
 * P07: full or partial refund, recorded here and paid back by the restaurant outside the platform.
 * The API takes an amount and a reason text: the item checklist only fills the amount, and the
 * method (cash/terminal) and the note are written into the reason.
 */
function RefundDialog({
  open,
  onClose,
  order,
  max,
  busy,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  order: MerchantOrder;
  max: number;
  busy: boolean;
  onConfirm: (amountOre: number, reason: string, method: RefundMethod) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [whole, setWhole] = useState(true);
  const [amount, setAmount] = useState('');
  const [lines, setLines] = useState<string[]>([]);
  const [reason, setReason] = useState<(typeof REFUND_REASONS)[number] | ''>('');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<RefundMethod>('cash');
  const [error, setError] = useState<string | null>(null);
  const paid = order.payment?.amountPaidOre ?? 0;
  const refunded = order.payment?.amountRefundedOre ?? 0;

  function reset() {
    setWhole(true);
    setAmount('');
    setLines([]);
    setReason('');
    setNote('');
    setMethod('cash');
    setError(null);
  }

  function toggleLine(id: string, on: boolean) {
    const next = on ? [...lines, id] : lines.filter((x) => x !== id);
    setLines(next);
    const sum = order.items.filter((i) => next.includes(i.id)).reduce((n, i) => n + i.lineTotalOre, 0);
    setWhole(false);
    setAmount(sum ? kroner(Math.min(sum, max)) : '');
  }

  function submit() {
    const ore = whole ? max : parseKroner(amount);
    if (!ore || ore <= 0) return setError(t('merchant.pay.amountInvalid'));
    if (ore > max) return setError(t('merchant.refund.tooMuch', { amount: formatMoney(max, locale) }));
    if (!reason) return setError(t('merchant.reason.required'));
    if (reason === 'other' && note.trim().length < 3) return setError(t('merchant.refund.noteRequired'));
    // The method is stored as its own field (P07); the reason text stays readable on receipts.
    const text = [t(`merchant.refund.reasons.${reason}`), note.trim()].filter(Boolean).join(': ');
    if (text.length > REFUND_TEXT_MAX) return setError(t('merchant.refund.tooLong'));
    setError(null);
    onConfirm(ore, text, method);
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
        size="md"
        title={t('merchant.refund.titleFor', { number: order.orderNumber })}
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
          <p className="tnum text-body text-ink-800">
            {t('merchant.refund.summary', { paid: formatMoney(paid, locale), refunded: formatMoney(refunded, locale) })}
          </p>
          <FormError message={error} />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 font-semibold text-ink-900">{t('merchant.refund.amount')}</legend>
            <label className="flex min-h-11 items-center gap-3">
              <input type="radio" name="refund-amount" checked={whole} onChange={() => setWhole(true)} className="size-4 accent-brand-700" />
              <span className="text-body text-ink-900">{t('merchant.refund.whole', { amount: formatMoney(max, locale) })}</span>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex min-h-11 items-center gap-3">
                <input type="radio" name="refund-amount" checked={!whole} onChange={() => setWhole(false)} className="size-4 accent-brand-700" />
                <span className="text-body text-ink-900">{t('merchant.refund.partial')}</span>
              </label>
              <div className="w-36">
                <Input
                  inputMode="decimal"
                  aria-label={t('merchant.refund.partialAmount')}
                  value={amount}
                  trailing="kr."
                  className="text-right"
                  onFocus={() => setWhole(false)}
                  onChange={(e) => {
                    setWhole(false);
                    setAmount(e.target.value);
                  }}
                />
              </div>
            </div>
          </fieldset>
          {order.items.length > 1 ? (
            <details className="rounded-md border border-border-subtle px-3 py-2">
              <summary className="cursor-pointer text-body font-semibold text-ink-900">{t('merchant.refund.pickItems')}</summary>
              <div className="mt-2 flex flex-col gap-2">
                {order.items.map((i) => (
                  <Checkbox
                    key={i.id}
                    checked={lines.includes(i.id)}
                    onCheckedChange={(v) => toggleLine(i.id, v === true)}
                    label={`${i.qty} × ${(locale === 'en' && i.nameEn) || i.nameDa} · ${formatMoney(i.lineTotalOre, locale)}`}
                  />
                ))}
              </div>
            </details>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('merchant.refund.reason')} required>
              <NativeSelect value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
                <option value="">{t('merchant.refund.choose')}</option>
                {REFUND_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {t(`merchant.refund.reasons.${r}`)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <fieldset>
              <legend className="mb-1.5 text-body font-semibold text-ink-900">{t('merchant.refund.how')}</legend>
              <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2">
                {REFUND_METHODS.map((m) => (
                  <label key={m} className="flex items-center gap-2">
                    <input type="radio" name="refund-method" checked={method === m} onChange={() => setMethod(m)} className="size-4 accent-brand-700" />
                    <span className="text-body text-ink-900">{t(`merchant.refund.methods.${m}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
          <Field label={t('merchant.refund.note')} required={reason === 'other'} optionalText={reason === 'other' ? undefined : t('common.optional')}>
            <Textarea rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Alert tone="info">{t('merchant.refund.offline')}</Alert>
        </div>
      </DialogContent>
    </Dialog>
  );
}
