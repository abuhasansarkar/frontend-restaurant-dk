'use client';

import { SharePosition } from '@/components/delivery-tracking';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Banknote, ChevronRight, CircleCheck, Clock, CloudOff, MapPin, Navigation, Phone, TriangleAlert } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, useOnline } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';
import { formatMoney, formatPhone, formatTime } from '@/lib/format';
import { useWakeLock } from '@/lib/merchant/kitchen';
import {
  addressOf,
  amountDue,
  isPrepaid,
  nextStep,
  refreshDriver,
  runStep,
  tasksKey,
  useActiveTasks,
  useCurrentShifts,
  useDriverRoom,
  useTask,
  waitsForKitchen,
  type Step,
  type Task,
} from '@/lib/driver/tasks';
import { driverErrorMessage } from '@/lib/driver/errors';
import { useQueuedFor } from '@/lib/driver/outbox';
import { translateDynamic } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { InstallCard } from './install-card';

const card = 'rounded-lg border border-border-subtle bg-surface p-4 shadow-e1';

/** Shows "A-1044 er taget fra dig" when the restaurant takes a task back. */
function useTakenAwayToast() {
  const t = useT();
  const queryClient = useQueryClient();
  return useCallback(
    (payload: unknown) => {
      const id = (payload as { assignmentId?: string } | null)?.assignmentId;
      const cached = queryClient.getQueryData<Task[]>([...tasksKey, 'active']);
      const task = cached?.find((x) => x.id === id);
      if (task) toast.info({ title: t('driver.tasks.takenAway', { number: task.order.orderNumber }) });
    },
    [queryClient, t],
  );
}

/** Runs a step; on a version conflict the task is refetched and the driver told. */
function useStep() {
  const t = useT();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  async function run(task: Task, step: Step, success: string) {
    setBusy(`${task.id}:${step}`);
    try {
      const { queued } = await runStep(task, step);
      if (queued) toast.info({ title: t('driver.offline.queued', { number: task.order.orderNumber }) });
      else toast.success({ title: success });
    } catch (e) {
      toast.error({ title: driverErrorMessage(t, e) });
    } finally {
      setBusy(null);
      refreshDriver(queryClient);
    }
  }
  return { run, busy };
}

function stepLabel(t: ReturnType<typeof useT>, step: Step) {
  return t(`driver.steps.${step === 'picked-up' ? 'pickedUp' : step === 'out-for-delivery' ? 'outForDelivery' : 'accept'}`);
}

function ShiftNudge() {
  const t = useT();
  const href = useHref();
  const shifts = useCurrentShifts();
  if (shifts.isPending || (shifts.data?.length ?? 0) > 0) return null;
  return (
    <Alert
      tone="warning"
      title={t('driver.tasks.startShift')}
      action={
        <Button asChild size="sm">
          <Link href={href('/delivery/shift')}>{t('driver.shift.start')}</Link>
        </Button>
      }
    />
  );
}

/** "Opkræv 218,00 kr." or "Betalt online". */
function Collect({ task, big }: { task: Task; big?: boolean }) {
  const t = useT();
  const locale = useLocale();
  return isPrepaid(task) ? (
    <p className={cn('inline-flex items-center gap-2 text-ink-800', big && 'text-body-lg')}>
      <CircleCheck aria-hidden className="size-4 text-success-ink" />
      {t('driver.tasks.paidOnline')}
    </p>
  ) : (
    <p className={cn('inline-flex items-center gap-2 font-bold text-ink-900', big && 'text-h3')}>
      <Banknote aria-hidden className="size-5" />
      {t('driver.tasks.collect', { amount: formatMoney(amountDue(task), locale) })}
    </p>
  );
}

function When({ task }: { task: Task }) {
  const t = useT();
  const locale = useLocale();
  if (waitsForKitchen(task) || (task.status === 'assigned' && task.order.status !== 'ready')) {
    return task.order.estimatedReadyAt ? (
      <span className="tnum">{t('driver.tasks.readyAt', { time: formatTime(task.order.estimatedReadyAt, locale) })}</span>
    ) : (
      <span>{t('driver.tasks.notReady')}</span>
    );
  }
  if (task.order.status === 'ready' && ['assigned', 'accepted'].includes(task.status)) return <span>{t('driver.tasks.readyNow')}</span>;
  return task.order.estimatedDeliveryAt ? (
    <span className="tnum">{t('driver.tasks.eta', { time: formatTime(task.order.estimatedDeliveryAt, locale) })}</span>
  ) : null;
}

function AddressLine({ task }: { task: Task }) {
  const a = addressOf(task);
  if (!a) return null;
  return (
    <p className="flex items-start gap-2 text-ink-900">
      <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-600" />
      <span>
        {a.street} {a.houseNo}
        {a.floor || a.door ? `, ${[a.floor ? `${a.floor}.` : null, a.door].filter(Boolean).join(' ')}` : ''}
        {a.postcode ? ` · ${a.postcode} ${a.city ?? ''}` : ''}
      </span>
    </p>
  );
}

// ---- D03 Task list -----------------------------------------------------------------------------

/** `/delivery` (D03): the driver's active tasks, newest assignments with an accept button. */
export function TaskListPage() {
  const t = useT();
  const tasks = useActiveTasks();
  useDriverRoom(useTakenAwayToast());
  const list = tasks.data ?? [];
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h2 font-bold text-ink-900">{t('driver.tasks.title', { count: list.length })}</h1>
      <ShiftNudge />
      <InstallCard />
      {tasks.isPending ? (
        <Skeleton className="h-40 rounded-lg" />
      ) : tasks.isError ? (
        <ErrorState error={tasks.error} onRetry={() => void tasks.refetch()} className={card} />
      ) : list.length === 0 ? (
        <EmptyState icon={<Clock />} title={t('driver.tasks.emptyTitle')} body={t('driver.tasks.emptyBody')} className={card} />
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((task) => (
            <li key={task.id}>
              <TaskCard task={task} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TaskCard({ task }: { task: Task }) {
  const t = useT();
  const href = useHref();
  const queued = useQueuedFor(task.id);
  const { run, busy } = useStep();
  const target = href(`/delivery/task/${task.id}`);
  return (
    <article aria-labelledby={`task-${task.id}`} className={cn(card, 'flex flex-col gap-2', task.status === 'assigned' && 'border-brand-600')}>
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 id={`task-${task.id}`} className="tnum text-h3 font-bold text-ink-900">
            <Link href={target} className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600">
              {task.order.orderNumber}
            </Link>
          </h2>
          <p className="text-caption text-ink-600">{task.restaurant.name}</p>
        </div>
        <div className="flex flex-wrap justify-end gap-1">
          {task.status === 'assigned' ? (
            <Badge tone="action" size="sm">
              {t('driver.tasks.new')}
            </Badge>
          ) : null}
          {task.order.minAge ? (
            <Badge tone="warning" size="sm">
              {task.order.minAge}+
            </Badge>
          ) : null}
          <StatusChip domain="assignment" value={task.status} size="sm" />
          {queued ? <QueuedBadge /> : null}
        </div>
      </header>
      <p className="text-caption font-semibold text-ink-800">
        <When task={task} />
      </p>
      <AddressLine task={task} />
      {task.status === 'failed' ? <p className="text-body text-warning-ink">{t('driver.tasks.failedWaiting')}</p> : <Collect task={task} />}
      {task.status === 'assigned' ? (
        <Button
          size="lg"
          className="mt-1"
          disabled={!!queued}
          loading={busy === `${task.id}:accept`}
          onClick={() => void run(task, 'accept', t('driver.steps.accepted', { number: task.order.orderNumber }))}
        >
          {t('driver.steps.accept')}
        </Button>
      ) : (
        <Button asChild size="lg" variant="outline" className="mt-1">
          <Link href={target}>
            {t('driver.tasks.open')}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        </Button>
      )}
    </article>
  );
}

// ---- D04 Task detail ---------------------------------------------------------------------------

/** `/delivery/task/[id]` (D04): one delivery and one big button for the next step. */
export function TaskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const href = useHref();
  const task = useTask(id);
  const [gone, setGone] = useState(false);
  useDriverRoom(useCallback((payload: unknown) => (payload as { assignmentId?: string } | null)?.assignmentId === id && setGone(true), [id]));

  if (task.isPending) return <Skeleton className="h-96 rounded-lg" />;
  if (task.isError)
    return (
      <div className="flex flex-col gap-4">
        <BackLink />
        <ErrorState error={task.error} onRetry={() => void task.refetch()} className={card} />
      </div>
    );
  if (gone || task.data.status === 'unassigned')
    return (
      <EmptyState
        icon={<TriangleAlert />}
        title={t('driver.task.movedTitle')}
        body={t('driver.task.movedBody')}
        variant="page"
        action={
          <Button asChild>
            <Link href={href('/delivery')}>{t('driver.task.backToTasks')}</Link>
          </Button>
        }
      />
    );
  return <TaskDetail task={task.data} />;
}

function BackLink({ label }: { label?: ReactNode }) {
  const t = useT();
  const href = useHref();
  return (
    <Link href={href('/delivery')} className="inline-flex min-h-11 items-center gap-2 self-start font-semibold text-ink-800 underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden className="size-4" />
      {label ?? t('driver.task.back')}
    </Link>
  );
}

const ACTIVE = new Set(['assigned', 'accepted', 'picked_up', 'out_for_delivery']);

function WakeLock() {
  useWakeLock();
  return null;
}

function TaskDetail({ task }: { task: Task }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const online = useOnline();
  const queued = useQueuedFor(task.id);
  const { run, busy } = useStep();
  const a = addressOf(task);
  const step = nextStep(task);
  const active = ACTIVE.has(task.status);
  const blocked = waitsForKitchen(task);
  const timeline = (
    [
      ['assigned', task.assignedAt],
      ['accepted', task.acceptedAt],
      ['picked_up', task.pickedUpAt],
      ['out_for_delivery', task.outForDeliveryAt],
      ['delivered', task.deliveredAt],
      ['failed', task.failedAt],
    ] as const
  ).filter(([, at]) => at);

  return (
    <div className="flex flex-col gap-4 pb-28">
      {active ? <WakeLock /> : null}
      {online && !queued && ['picked_up', 'out_for_delivery'].includes(task.status) ? <SharePosition key={task.id} taskId={task.id} /> : null}
      <BackLink />
      <header className="flex items-start justify-between gap-2">
        <div>
          <h1 className="tnum text-h2 font-bold text-ink-900">{task.order.orderNumber}</h1>
          <p className="text-caption text-ink-600">{task.restaurant.name}</p>
        </div>
        <StatusChip domain="assignment" value={task.status} />
      </header>

      <section aria-labelledby="customer" className={cn(card, 'flex flex-col gap-2')}>
        <h2 id="customer" className="text-body-lg font-bold text-ink-900">
          {task.customer.name}
        </h2>
        <AddressLine task={task} />
        {a?.instructions ? <p className="text-body text-ink-700">“{a.instructions}”</p> : null}
        {active ? (
          <div className="mt-1 flex flex-wrap gap-2">
            {task.navigation ? (
              <>
                <Button asChild variant="outline">
                  <a href={task.navigation.google} target="_blank" rel="noopener noreferrer">
                    <Navigation aria-hidden className="size-4" />
                    {t('driver.task.navigateGoogle')}
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <a href={task.navigation.apple} target="_blank" rel="noopener noreferrer">
                    <Navigation aria-hidden className="size-4" />
                    {t('driver.task.navigateApple')}
                  </a>
                </Button>
              </>
            ) : null}
            {task.customer.phone ? (
              <Button asChild variant="outline">
                <a href={`tel:${task.customer.phone}`}>
                  <Phone aria-hidden className="size-4" />
                  {t('driver.task.call', { phone: formatPhone(task.customer.phone) })}
                </a>
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>

      <section aria-labelledby="items" className={cn(card, 'flex flex-col gap-2')}>
        <h2 id="items" className="font-bold text-ink-900">
          {t('driver.task.items', { count: task.order.items.reduce((n, i) => n + i.qty, 0) })}
        </h2>
        <ul className="flex flex-col gap-1 text-body text-ink-800">
          {task.order.items.map((i, n) => (
            <li key={n}>
              <span className="tnum font-semibold">{i.qty} ×</span> {i.name}
              {i.variant ? ` (${i.variant})` : ''}
              {i.options.length ? <span className="block text-caption text-ink-600">{i.options.join(', ')}</span> : null}
            </li>
          ))}
        </ul>
        {task.order.minAge && active ? <Alert tone="warning">{t('driver.age.notice', { age: task.order.minAge })}</Alert> : null}
        {task.order.note ? <p className="rounded-md bg-warning-tint px-3 py-2 text-caption text-warning-ink">“{task.order.note}”</p> : null}
        <div className="border-t border-border-subtle pt-2">
          <Collect task={task} big />
          {!isPrepaid(task) ? <p className="text-caption text-ink-600">{t('driver.task.payAtDoor')}</p> : null}
        </div>
      </section>

      {task.status === 'failed' ? (
        <Alert tone="warning" title={t('driver.tasks.failedWaiting')}>
          {task.failReason ? translateDynamic(t, `merchant.failReason.${task.failReason}`, task.failReason) : null}
        </Alert>
      ) : null}

      <section aria-labelledby="timeline" className={cn(card, 'flex flex-col gap-1')}>
        <h2 id="timeline" className="font-bold text-ink-900">
          {t('driver.task.timeline')}
        </h2>
        <ol className="flex flex-wrap gap-x-3 gap-y-1 text-caption text-ink-700">
          {timeline.map(([status, at]) => (
            <li key={status} className="tnum">
              {t(`status.assignment.${status}`)} {formatTime(at!, locale)}
            </li>
          ))}
        </ol>
      </section>

      {step ? (
        <div data-bottom-bar="task" className="fixed inset-x-0 bottom-16 z-10 border-t border-border-subtle bg-surface/95 px-4 py-3 backdrop-blur">
          <div className="mx-auto flex w-full max-w-xl flex-col gap-2">
            {blocked ? (
              <p className="text-caption font-semibold text-warning-ink">
                {t('driver.task.notReady')}
                {task.order.estimatedReadyAt ? ` · ${t('driver.tasks.readyAt', { time: formatTime(task.order.estimatedReadyAt, locale) })}` : ''}
              </p>
            ) : null}
            {queued ? (
              <p className="flex items-center gap-2 text-caption font-semibold text-ink-700">
                <QueuedBadge />
              </p>
            ) : !online ? (
              <p className="text-caption font-semibold text-ink-700">{t('driver.task.offline')}</p>
            ) : null}
            {step === 'complete' ? (
              <>
                <Button asChild size="lg" className="h-14">
                  <Link href={href(`/delivery/task/${task.id}/complete`)}>{t('driver.steps.delivered')}</Link>
                </Button>
                <Link
                  href={href(`/delivery/task/${task.id}/fail`)}
                  className="inline-flex min-h-11 items-center justify-center font-semibold text-danger-ink underline-offset-4 hover:underline"
                >
                  {t('driver.task.cantDeliver')}
                </Link>
              </>
            ) : (
              <Button
                size="lg"
                className="h-14"
                disabled={blocked || !!queued}
                loading={busy === `${task.id}:${step}`}
                onClick={() =>
                  void run(task, step, t(`driver.steps.done.${step === 'picked-up' ? 'pickedUp' : step === 'out-for-delivery' ? 'outForDelivery' : 'accept'}`))
                }
              >
                {stepLabel(t, step)}
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export { BackLink };

/** "Sendes når du er online": an action for this task is waiting in the offline queue. */
function QueuedBadge() {
  const t = useT();
  return (
    <Badge tone="warning" size="sm">
      <CloudOff aria-hidden className="size-3.5" />
      {t('driver.offline.badge')}
    </Badge>
  );
}
