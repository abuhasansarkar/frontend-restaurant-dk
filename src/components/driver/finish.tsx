'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Banknote, CircleCheck, CreditCard, Phone, Plus, Split, Trash2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button, IconButton } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState, useOnline } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { Checkbox } from '@/components/ui/checkbox';
import { FormError } from '@/components/auth/form-error';
import { OtpInput } from '@/components/auth/otp-input';
import { isApiError } from '@/lib/api/errors';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { kroner, parseKroner } from '@/lib/merchant/money';
import {
  amountDue,
  CASH_TOLERANCE_ORE,
  completeTask,
  FAIL_NOTE_MAX,
  FAIL_REASONS,
  HANDOVERS,
  PIN_LENGTH,
  failTask,
  isPrepaid,
  MAX_PARTS,
  refreshDriver,
  TERMINAL_REF_MAX,
  useTask,
  type Collection,
  type FailReason,
  type Handover,
  type HandoverProof,
  type Task,
} from '@/lib/driver/tasks';
import { driverErrorMessage } from '@/lib/driver/errors';
import { useHref, useLocale, useT } from '@/i18n/client';
import { BackLink } from './tasks';

const card = 'rounded-lg border border-border-subtle bg-surface p-4 shadow-e1';

/**
 * Loads the task from the URL and checks it is on the way. Once it was, the form stays up: the
 * refetch after a successful submit must not swap the success screen for "not on the way".
 */
function OnTheWay({ children }: { children: (task: Task) => React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const href = useHref();
  const task = useTask(id);
  const [seen, setSeen] = useState<Task | null>(null);
  const live = task.data?.status === 'out_for_delivery' ? task.data : null;
  if (live && seen?.version !== live.version) setSeen(live);
  const current = live ?? seen;
  if (current) return <>{children(current)}</>;
  if (task.isPending) return <Skeleton className="h-96 rounded-lg" />;
  if (task.isError) return <ErrorState error={task.error} onRetry={() => void task.refetch()} className={card} />;
  return (
    <div className="flex flex-col gap-4">
      <BackLink />
      <Alert tone="info" title={t('driver.finish.notOnTheWay')}>
        <Link href={href(`/delivery/task/${task.data.id}`)} className="font-semibold underline-offset-4 hover:underline">
          {t('driver.tasks.open')}
        </Link>
      </Alert>
    </div>
  );
}

// ---- D05 Delivery failed -----------------------------------------------------------------------

/** `/delivery/task/[id]/fail` (D05). */
export function FailPage() {
  return <OnTheWay>{(task) => <FailForm task={task} />}</OnTheWay>;
}

function FailForm({ task }: { task: Task }) {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const online = useOnline();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState<FailReason | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!reason) return setError(t('driver.fail.reasonRequired'));
    if (reason === 'other' && !note.trim()) return setError(t('driver.fail.noteRequired'));
    setBusy(true);
    setError(null);
    try {
      const { queued } = await failTask(task, reason, note.trim());
      toast.info({
        title: queued ? t('driver.offline.queued', { number: task.order.orderNumber }) : t('driver.fail.done', { number: task.order.orderNumber }),
      });
      refreshDriver(queryClient);
      router.push(href('/delivery'));
    } catch (e) {
      setError(driverErrorMessage(t, e));
      refreshDriver(queryClient);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <BackLink label={t('driver.task.back')} />
      <h1 className="text-h2 font-bold text-ink-900">{t('driver.fail.title', { number: task.order.orderNumber })}</h1>
      <FormError message={error} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-body-lg font-semibold text-ink-900">{t('driver.fail.what')}</legend>
        {FAIL_REASONS.filter((r) => r !== 'age_not_verified' || task.order.minAge).map((r) => (
          <label
            key={r}
            className="flex min-h-14 cursor-pointer items-center gap-3 rounded-md border border-border-subtle bg-surface px-4 has-checked:border-brand-600 has-checked:bg-brand-50"
          >
            <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="size-5 accent-brand-700" />
            <span className="text-body text-ink-900">{t(`driver.fail.reasons.${r}`)}</span>
          </label>
        ))}
      </fieldset>
      {reason === 'no_answer' && task.customer.phone ? (
        <Alert
          tone="info"
          title={t('driver.fail.calledTip')}
          action={
            <Button asChild size="sm" variant="outline">
              <a href={`tel:${task.customer.phone}`}>
                <Phone aria-hidden className="size-4" />
                {t('driver.fail.callAgain')}
              </a>
            </Button>
          }
        />
      ) : null}
      <Field label={t('driver.fail.note')} required={reason === 'other'} hint={t('driver.fail.noteHint', { max: FAIL_NOTE_MAX })}>
        <Textarea rows={3} maxLength={FAIL_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Alert tone="info">{t('driver.fail.bringBack')}</Alert>
      {!online ? <p className="text-caption font-semibold text-ink-700">{t('driver.task.offline')}</p> : null}
      <Button type="submit" variant="danger" size="lg" className="h-14" loading={busy}>
        {t('driver.fail.submit')}
      </Button>
    </form>
  );
}

// ---- D06 Cash collection / complete ------------------------------------------------------------

type Mode = 'cash' | 'terminal' | 'split';
type Part = { method: 'cash' | 'terminal'; amount: string; ref: string };

/** `/delivery/task/[id]/complete` (D06). */
export function CompletePage() {
  return <OnTheWay>{(task) => <CompleteForm task={task} />}</OnTheWay>;
}

function CompleteForm({ task }: { task: Task }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const online = useOnline();
  const queryClient = useQueryClient();
  const prepaid = isPrepaid(task);
  const due = amountDue(task);
  const [mode, setMode] = useState<Mode>('cash');
  const [amount, setAmount] = useState('');
  const [ref, setRef] = useState('');
  const [parts, setParts] = useState<Part[]>([
    { method: 'cash', amount: '', ref: '' },
    { method: 'terminal', amount: '', ref: '' },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmShort, setConfirmShort] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [noPin, setNoPin] = useState(false);
  const [handover, setHandover] = useState<Handover | ''>('');
  const [idChecked, setIdChecked] = useState(false);
  const minAge = task.order.minAge;
  const withoutPin = noPin || task.pinLocked;
  // F37: food with an age limit is handed to a person, never left at the door.
  const handovers = HANDOVERS.filter((h) => !(minAge && h === 'left_at_door'));

  /** What is still missing for the hand-over itself, or null. */
  function proofProblem(): string | null {
    if (task.pinRequired && !withoutPin && pin.length !== PIN_LENGTH) return t('driver.pin.missing');
    if (task.pinRequired && withoutPin && !handover) return t('driver.pin.reasonMissing');
    if (minAge && !idChecked) return t('driver.age.required');
    return null;
  }

  const proof: HandoverProof = {
    ...(task.pinRequired ? (withoutPin ? (handover ? { handover } : {}) : { pin }) : {}),
    ...(minAge ? { idChecked } : {}),
  };

  const collections: Collection[] | null =
    mode === 'split'
      ? parts.every((p) => parseKroner(p.amount))
        ? parts.map((p) => ({
            method: p.method,
            amountOre: parseKroner(p.amount)!,
            ...(p.method === 'terminal' && p.ref.trim() ? { terminalRef: p.ref.trim() } : {}),
          }))
        : null
      : amount.trim() !== '' && parseKroner(amount) !== null
        ? [{ method: mode, amountOre: parseKroner(amount)!, ...(mode === 'terminal' && ref.trim() ? { terminalRef: ref.trim() } : {}) }]
        : null;
  const total = collections?.reduce((n, c) => n + c.amountOre, 0) ?? null;
  const diff = total === null ? null : total - due;

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => router.push(href('/delivery')), 2000);
    return () => clearTimeout(timer);
  }, [done, router, href]);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const { queued } = await completeTask(task, prepaid ? { prepaid: true } : { parts: collections! }, proof);
      refreshDriver(queryClient);
      setDone(
        queued
          ? t('driver.offline.queuedComplete')
          : prepaid
            ? t('driver.complete.donePrepaid')
            : t('driver.complete.done', { amount: formatMoney(total!, locale), method: t(`driver.complete.modes.${mode}`).toLowerCase() }),
      );
    } catch (e) {
      if (isApiError(e) && e.code === 'DELIVERY_PIN_INVALID') setPin('');
      setError(driverErrorMessage(t, e));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      refreshDriver(queryClient);
    } finally {
      setBusy(false);
      setConfirmShort(false);
    }
  }

  function submit() {
    const problem = proofProblem();
    if (problem) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return setError(problem);
    }
    if (prepaid) return void send();
    if (!collections || !total) return setError(t('driver.complete.amountInvalid'));
    if (diff! < 0 && !(mode === 'cash' && -diff! <= CASH_TOLERANCE_ORE)) return setConfirmShort(true);
    void send();
  }

  if (done)
    return (
      <div role="status" className="flex flex-col items-center gap-3 py-16 text-center">
        <CircleCheck aria-hidden className="size-16 text-success-ink" />
        <p className="text-h2 font-bold text-ink-900">{t('driver.complete.deliveredTitle')}</p>
        <p className="text-body-lg text-ink-800">{done}</p>
      </div>
    );

  const quick = [due, Math.ceil(due / 5000) * 5000, Math.ceil(due / 10000) * 10000].filter((v, i, all) => all.indexOf(v) === i);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <BackLink label={t('driver.task.back')} />
      <h1 className="text-h2 font-bold text-ink-900">{t('driver.complete.title', { number: task.order.orderNumber })}</h1>
      <FormError message={error} />
      {task.pinRequired ? (
        <section aria-labelledby="pin-title" className={cn(card, 'flex flex-col gap-3')}>
          <h2 id="pin-title" className="text-body-lg font-bold text-ink-900">
            {withoutPin ? t('driver.pin.withoutTitle') : t('driver.pin.title')}
          </h2>
          {withoutPin ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-body text-ink-800">{task.pinLocked ? t('driver.pin.locked') : t('driver.pin.withoutBody')}</legend>
              {handovers.map((h) => (
                <label
                  key={h}
                  className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-border-subtle bg-surface px-4 has-checked:border-brand-600 has-checked:bg-brand-50"
                >
                  <input type="radio" name="handover" value={h} checked={handover === h} onChange={() => setHandover(h)} className="size-5 accent-brand-700" />
                  <span className="text-body text-ink-900">{t(`driver.pin.handover.${h}`)}</span>
                </label>
              ))}
            </fieldset>
          ) : (
            <>
              <p id="pin-hint" className="text-body text-ink-800">
                {t('driver.pin.body')}
              </p>
              <OtpInput value={pin} onChange={setPin} length={PIN_LENGTH} disabled={busy} labelledBy="pin-title" describedBy="pin-hint" />
            </>
          )}
          {task.pinLocked ? null : (
            <Button type="button" variant="link" className="self-start" onClick={() => setNoPin((v) => !v)}>
              {noPin ? t('driver.pin.useCode') : t('driver.pin.noCode')}
            </Button>
          )}
        </section>
      ) : null}
      {minAge ? (
        <div className={card}>
          <Checkbox
            checked={idChecked}
            onCheckedChange={(v) => setIdChecked(v === true)}
            label={t('driver.age.checked', { age: minAge })}
            description={t('driver.age.hint')}
          />
        </div>
      ) : null}
      {prepaid ? (
        <Alert tone="success" title={t('driver.complete.prepaid')} />
      ) : (
        <>
          <p className={cn(card, 'text-h3 font-bold text-ink-900')}>{t('driver.tasks.collect', { amount: formatMoney(due, locale) })}</p>
          <div role="radiogroup" aria-label={t('driver.complete.how')} className="grid grid-cols-3 gap-2">
            {(
              [
                ['cash', Banknote],
                ['terminal', CreditCard],
                ['split', Split],
              ] as const
            ).map(([m, Icon]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => setMode(m)}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 rounded-md border px-2 text-body font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
                  mode === m ? 'border-brand-600 bg-brand-50 text-ink-900' : 'border-border-subtle bg-surface text-ink-700',
                )}
              >
                <Icon aria-hidden className="size-5" />
                {t(`driver.complete.modes.${m}`)}
              </button>
            ))}
          </div>

          {mode === 'split' ? (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 font-semibold text-ink-900">{t('driver.complete.parts')}</legend>
              {parts.map((p, i) => (
                <div key={i} className="grid grid-cols-[7rem_1fr_auto] items-end gap-2">
                  <Field label={t('driver.complete.method')}>
                    <NativeSelect
                      value={p.method}
                      onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, method: e.target.value as Part['method'] } : x)))}
                    >
                      <option value="cash">{t('driver.complete.modes.cash')}</option>
                      <option value="terminal">{t('driver.complete.modes.terminal')}</option>
                    </NativeSelect>
                  </Field>
                  <Field label={t('driver.complete.amount')}>
                    <Input
                      inputMode="decimal"
                      value={p.amount}
                      trailing="kr."
                      className="text-right"
                      onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
                    />
                  </Field>
                  <IconButton
                    type="button"
                    size="lg"
                    disabled={parts.length <= 2}
                    label={t('driver.complete.removePart', { n: i + 1 })}
                    onClick={() => setParts(parts.filter((_, j) => j !== i))}
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </IconButton>
                  {p.method === 'terminal' ? (
                    <Field label={t('driver.complete.terminalRef')} optionalText={t('common.optional')} className="col-span-3">
                      <Input
                        maxLength={TERMINAL_REF_MAX}
                        value={p.ref}
                        onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, ref: e.target.value } : x)))}
                      />
                    </Field>
                  ) : null}
                </div>
              ))}
              {parts.length < MAX_PARTS ? (
                <Button type="button" variant="outline" className="self-start" onClick={() => setParts([...parts, { method: 'cash', amount: '', ref: '' }])}>
                  <Plus aria-hidden className="size-4" />
                  {t('driver.complete.addPart')}
                </Button>
              ) : null}
              <p className="tnum text-body text-ink-800">{t('driver.complete.remaining', { amount: formatMoney(Math.max(0, due - (total ?? 0)), locale) })}</p>
            </fieldset>
          ) : (
            <>
              <Field label={t('driver.complete.received')}>
                <div className="w-44">
                  <Input inputMode="decimal" value={amount} trailing="kr." className="text-right" onChange={(e) => setAmount(e.target.value)} />
                </div>
              </Field>
              {mode === 'cash' ? (
                <div className="flex flex-wrap gap-2" role="group" aria-label={t('driver.complete.quick')}>
                  {quick.map((v, i) => (
                    <Button key={v} type="button" variant="outline" size="sm" onClick={() => setAmount(kroner(v))}>
                      {i === 0 ? t('driver.complete.exact') : formatMoney(v, locale)}
                    </Button>
                  ))}
                </div>
              ) : (
                <Field label={t('driver.complete.terminalRef')} optionalText={t('common.optional')}>
                  <Input maxLength={TERMINAL_REF_MAX} value={ref} onChange={(e) => setRef(e.target.value)} />
                </Field>
              )}
            </>
          )}

          {diff !== null && diff !== 0 ? (
            <p
              aria-live="polite"
              className={cn(
                'text-body font-semibold',
                diff > 0 ? 'text-success-ink' : mode === 'cash' && -diff <= CASH_TOLERANCE_ORE ? 'text-ink-700' : 'text-warning-ink',
              )}
            >
              {diff > 0
                ? t('driver.complete.tip', { amount: formatMoney(diff, locale) })
                : mode === 'cash' && -diff <= CASH_TOLERANCE_ORE
                  ? t('driver.complete.rounding')
                  : t('driver.complete.short', { amount: formatMoney(-diff, locale) })}
            </p>
          ) : null}
        </>
      )}
      {!online ? <p className="text-caption font-semibold text-ink-700">{t('driver.task.offline')}</p> : null}
      <Button type="submit" size="lg" className="h-14" loading={busy} disabled={!prepaid && !collections}>
        {t('driver.complete.confirm')}
      </Button>

      <Dialog open={confirmShort} onOpenChange={(open) => !open && setConfirmShort(false)}>
        <DialogContent
          size="sm"
          title={t('driver.complete.shortTitle')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button loading={busy} onClick={() => void send()}>
                {t('driver.complete.shortContinue')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('driver.complete.shortBody', { amount: formatMoney(Math.abs(diff ?? 0), locale) })}</p>
        </DialogContent>
      </Dialog>
    </form>
  );
}
