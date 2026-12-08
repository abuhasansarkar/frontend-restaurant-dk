'use client';

import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { CalendarPlus, Copy, Plus, Trash2, X } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import { Field, Input, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { cn } from '@/lib/cn';
import { formatDate, formatTime } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { businessDay, useMerchantRestaurant } from '@/lib/merchant/orders';
import {
  PREP_MINUTES,
  useOpeningHours,
  useRestaurantActions,
  useSpecialHours,
  type HoursInterval,
  type MerchantRestaurant,
  type SpecialDay,
} from '@/lib/merchant/restaurant';
import type { MessageKey } from '@/i18n/translate';
import { useLocale, useT } from '@/i18n/client';
import { PauseControl } from './live-board';
import { SettingsTabs } from './settings-nav';

type Service = HoursInterval['service'];
const SERVICES: Service[] = ['all', 'delivery', 'pickup'];
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
const DEFAULT_RANGE = { opensAt: '11:00', closesAt: '22:00' };

const ERRORS: Partial<Record<string, MessageKey>> = {
  NO_SERVICE_ENABLED: 'merchant.hours.errors.NO_SERVICE_ENABLED',
};

/** "17.00" (da) / "17:00" (en). */
const hm = (value: string, locale: string) => (locale === 'da' ? value.replace(':', '.') : value);
const minutes = (value: string) => {
  const [h, m] = value.split(':').map(Number);
  return h! * 60 + m!;
};

/** 24-hour time on the 15-minute grid (native time inputs follow the browser's 12/24 h setting). */
const QUARTERS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
export function TimeSelect({
  value,
  onChange,
  closing,
  className,
  ...props
}: { value: string; onChange: (v: string) => void; closing?: boolean; className?: string } & Omit<ComponentProps<typeof NativeSelect>, 'value' | 'onChange'>) {
  const locale = useLocale();
  const options = closing ? [...QUARTERS.slice(1), '24:00'] : QUARTERS;
  const all = options.includes(value) ? options : [value, ...options];
  return (
    <NativeSelect value={value} onChange={(e) => onChange(e.target.value)} className={cn('tnum w-28', className)} {...props}>
      {all.map((v) => (
        <option key={v} value={v}>
          {hm(v, locale)}
        </option>
      ))}
    </NativeSelect>
  );
}

interface Row extends HoursInterval {
  key: string;
}
let keySeq = 0;
const newKey = () => `h${++keySeq}`;

/** Each range as minutes from the start of the week, split at midnight, to test for overlaps. */
function overlaps(rows: Row[]): Set<string> {
  const bad = new Set<string>();
  const spans = rows.map((r) => {
    const start = (r.weekday - 1) * 1440 + minutes(r.opensAt);
    let end = (r.weekday - 1) * 1440 + minutes(r.closesAt);
    if (end <= start) end += 1440; // past midnight
    return { r, start, end };
  });
  for (let i = 0; i < spans.length; i++)
    for (let j = i + 1; j < spans.length; j++) {
      const a = spans[i]!;
      const b = spans[j]!;
      const shared = a.r.service === 'all' || b.r.service === 'all' || a.r.service === b.r.service;
      if (shared && a.start < b.end && b.start < a.end) {
        bad.add(a.r.key);
        bad.add(b.r.key);
      }
    }
  return bad;
}

/** M04 — the restaurant's status now (pause, prep time), its weekly hours and its special days. */
export function OpeningHours() {
  const t = useT();
  const { rid } = useMerchant();
  const restaurant = useMerchantRestaurant(rid);
  const hours = useOpeningHours(rid);
  return (
    <div className="flex flex-col gap-6 pb-24">
      <PageHeader className="mb-0" title={t('nav.settings')} />
      <SettingsTabs />
      {restaurant.isPending || hours.isPending ? (
        <Skeleton className="h-[32rem] rounded-lg" />
      ) : restaurant.isError || hours.isError ? (
        <ErrorState
          error={restaurant.error ?? hours.error}
          onRetry={() => {
            void restaurant.refetch();
            void hours.refetch();
          }}
          variant="page"
        />
      ) : (
        <>
          <StatusNow restaurant={restaurant.data} />
          <div className="grid gap-6 2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <WeeklyHours key={hours.dataUpdatedAt} restaurant={restaurant.data} intervals={hours.data} />
            <SpecialDays />
          </div>
        </>
      )}
    </div>
  );
}

function StatusNow({ restaurant }: { restaurant: MerchantRestaurant }) {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const actions = useRestaurantActions(rid);
  const [prep, setPrep] = useState<number | null>(null);
  const status = restaurant.computedStatus;
  const paused = status.state === 'paused';
  const closesAt = status.delivery?.closesAt ?? status.pickup?.closesAt;
  const prepChoices = Array.from({ length: (PREP_MINUTES.max - PREP_MINUTES.min) / 5 + 1 }, (_, i) => PREP_MINUTES.min + i * 5);

  async function changePrep(value: number) {
    setPrep(value);
    try {
      await actions.setPrepTime(value);
      toast.success({ title: t('merchant.hours.prepSaved', { minutes: value }) });
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err) });
    } finally {
      setPrep(null);
    }
  }

  return (
    <section aria-labelledby="status-now" className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <h2 id="status-now" className="text-h3 font-bold text-ink-900">
        {t('merchant.hours.now')}
      </h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip domain="restaurantNow" value={status.state} />
          <span className="text-body text-ink-800">
            {paused
              ? restaurant.pausedUntil
                ? t('merchant.hours.pausedUntil', { time: formatTime(restaurant.pausedUntil, locale) })
                : t('merchant.hours.pausedOpen')
              : status.state === 'open' && closesAt
                ? t('merchant.hours.closesAt', { time: formatTime(closesAt, locale) })
                : status.nextOpenAt
                  ? t('merchant.hours.opensAt', { when: `${formatDate(status.nextOpenAt, locale)}, ${formatTime(status.nextOpenAt, locale)}` })
                  : t('merchant.hours.noHours')}
          </span>
        </div>
        {can('restaurant.pause') ? (
          <>
            <Field label={t('merchant.hours.prep')} className="w-40">
              <NativeSelect value={String(prep ?? restaurant.prepMinutes)} disabled={prep !== null} onChange={(e) => void changePrep(Number(e.target.value))}>
                {prepChoices.map((m) => (
                  <option key={m} value={m}>
                    {t('merchant.hours.minutes', { minutes: m })}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <PauseControl rid={rid} paused={paused} />
          </>
        ) : null}
      </div>
      {paused ? <Alert tone="warning">{t('merchant.hours.pausedNote')}</Alert> : null}
    </section>
  );
}

function WeeklyHours({ restaurant, intervals }: { restaurant: MerchantRestaurant; intervals: HoursInterval[] }) {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const actions = useRestaurantActions(rid);
  const editable = can('restaurant.hours.write');
  const initialRows = useMemo(() => intervals.map((i) => ({ ...i, key: newKey() })), [intervals]);
  const [rows, setRows] = useState<Row[]>(initialRows);
  const [lastOrder, setLastOrder] = useState(restaurant.lastOrderMinutes);
  const [scheduledWhenPaused, setScheduledWhenPaused] = useState(restaurant.acceptScheduledWhenPaused);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const plain = (r: Row[]): HoursInterval[] => r.map((i) => ({ weekday: i.weekday, service: i.service, opensAt: i.opensAt, closesAt: i.closesAt }));
  const strip = (r: Row[]) => JSON.stringify(plain(r));
  const hoursDirty = strip(rows) !== strip(initialRows);
  const restDirty = lastOrder !== restaurant.lastOrderMinutes || scheduledWhenPaused !== restaurant.acceptScheduledWhenPaused;
  const dirty = hoursDirty || restDirty;
  const clash = overlaps(rows);
  const same = new Set(rows.filter((r) => r.opensAt === r.closesAt).map((r) => r.key));

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const patch = (key: string, p: Partial<HoursInterval>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const copyMonday = () =>
    setRows((rs) => {
      const monday = rs.filter((r) => r.weekday === 1);
      return [
        ...rs.filter((r) => r.weekday === 1 || r.weekday > 5),
        ...[2, 3, 4, 5].flatMap((d) => monday.map((m) => ({ ...m, weekday: d, key: newKey() }))),
      ].sort((a, b) => a.weekday - b.weekday || minutes(a.opensAt) - minutes(b.opensAt));
    });

  async function save() {
    setShowErrors(true);
    if (clash.size || same.size) return;
    setBusy(true);
    setError(null);
    try {
      if (hoursDirty) await actions.setHours(plain(rows));
      if (restDirty) await actions.update({ lastOrderMinutes: lastOrder, acceptScheduledWhenPaused: scheduledWhenPaused });
      toast.success({ title: t('merchant.hours.saved') });
    } catch (err) {
      setError(merchantErrorMessage(t, err, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="weekly-hours" className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="weekly-hours" className="text-h3 font-bold text-ink-900">
            {t('merchant.hours.weekly')}
          </h2>
          <p className="text-caption text-ink-600">{t('merchant.hours.weeklyNote')}</p>
        </div>
        {editable ? (
          <Button type="button" variant="outline" size="sm" onClick={copyMonday}>
            <Copy aria-hidden />
            {t('merchant.hours.copyMonday')}
          </Button>
        ) : null}
      </div>
      <FormError message={error} />
      {showErrors && (clash.size || same.size) ? (
        <p role="alert" className="text-caption font-semibold text-danger-ink">
          {clash.size ? t('merchant.hours.overlap') : t('merchant.hours.sameTimes')}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-border-subtle">
        {WEEKDAYS.map((day) => {
          const dayRows = rows.filter((r) => r.weekday === day);
          const dayName = t(`merchant.hours.weekday.${day}` as MessageKey);
          return (
            <li key={day} className="grid gap-2 py-3 sm:grid-cols-[7rem_minmax(0,1fr)]">
              <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-start">
                <span className="text-body font-semibold text-ink-900">{dayName}</span>
                {editable ? (
                  <Checkbox
                    label={t('merchant.hours.closed')}
                    checked={dayRows.length === 0}
                    onCheckedChange={(on) =>
                      setRows((rs) =>
                        on
                          ? rs.filter((r) => r.weekday !== day)
                          : [...rs, { key: newKey(), weekday: day, service: 'all' as Service, ...DEFAULT_RANGE }].sort((a, b) => a.weekday - b.weekday),
                      )
                    }
                  />
                ) : null}
              </div>
              <div className="flex flex-col gap-2">
                {dayRows.length === 0 ? <p className="py-2 text-body text-ink-600">{t('merchant.hours.closedAllDay')}</p> : null}
                {dayRows.map((r) => {
                  const invalid = showErrors && (clash.has(r.key) || same.has(r.key));
                  const overnight = minutes(r.closesAt) <= minutes(r.opensAt) && r.closesAt !== r.opensAt;
                  return (
                    <div key={r.key} className="flex flex-wrap items-center gap-2">
                      <TimeSelect
                        value={r.opensAt}
                        disabled={!editable}
                        aria-invalid={invalid || undefined}
                        aria-label={t('merchant.hours.opensLabel', { day: dayName })}
                        onChange={(v) => patch(r.key, { opensAt: v })}
                      />
                      <span aria-hidden className="text-ink-600">
                        –
                      </span>
                      <TimeSelect
                        closing
                        value={r.closesAt}
                        disabled={!editable}
                        aria-invalid={invalid || undefined}
                        aria-label={t('merchant.hours.closesLabel', { day: dayName })}
                        onChange={(v) => patch(r.key, { closesAt: v })}
                      />
                      <NativeSelect
                        className="w-52"
                        value={r.service}
                        disabled={!editable}
                        aria-label={t('merchant.hours.serviceLabel', { day: dayName })}
                        onChange={(e) => patch(r.key, { service: e.target.value as Service })}
                      >
                        {SERVICES.map((s) => (
                          <option key={s} value={s}>
                            {t(`merchant.hours.service.${s}`)}
                          </option>
                        ))}
                      </NativeSelect>
                      {overnight ? <span className="text-caption text-ink-600">{t('merchant.hours.nextDay', { time: hm(r.closesAt, locale) })}</span> : null}
                      {editable ? (
                        <IconButton
                          type="button"
                          size="sm"
                          label={t('merchant.hours.removeRange', { day: dayName })}
                          onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                        >
                          <X aria-hidden />
                        </IconButton>
                      ) : null}
                    </div>
                  );
                })}
                {editable && dayRows.length > 0 && dayRows.length < 4 ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="self-start"
                    onClick={() => {
                      const last = dayRows[dayRows.length - 1]!;
                      const start = Math.min(minutes(last.closesAt === '00:00' ? '23:00' : last.closesAt) + 60, 23 * 60);
                      const time = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
                      setRows((rs) => [
                        ...rs,
                        { key: newKey(), weekday: day, service: 'all', opensAt: time(start), closesAt: time(Math.min(start + 120, 23 * 60 + 45)) },
                      ]);
                    }}
                  >
                    <Plus aria-hidden />
                    {t('merchant.hours.addRange')}
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>

      {can('restaurant.write') ? (
        <div className="flex flex-col gap-3 border-t border-border-subtle pt-4">
          <Field label={t('merchant.hours.lastOrder')} hint={t('merchant.hours.lastOrderHint')} className="w-56">
            <NativeSelect value={String(lastOrder)} onChange={(e) => setLastOrder(Number(e.target.value))}>
              {[0, 5, 10, 15, 20, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? t('merchant.hours.untilClosing') : t('merchant.hours.beforeClosing', { minutes: m })}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Switch label={t('merchant.hours.scheduledWhenPaused')} checked={scheduledWhenPaused} onCheckedChange={setScheduledWhenPaused} />
        </div>
      ) : null}

      {editable ? (
        <div className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center gap-2 border-t border-border-subtle bg-surface/95 px-4 py-3 shadow-e3 backdrop-blur md:left-20 xl:left-66">
          <span className="ml-auto text-caption text-ink-600">{dirty ? t('merchant.item.unsaved') : ''}</span>
          {dirty ? (
            <Button
              variant="outline"
              onClick={() => {
                setRows(initialRows);
                setLastOrder(restaurant.lastOrderMinutes);
                setScheduledWhenPaused(restaurant.acceptScheduledWhenPaused);
                setShowErrors(false);
              }}
            >
              {t('merchant.groups.discard')}
            </Button>
          ) : null}
          <Button loading={busy} disabled={!dirty} onClick={save}>
            {t('common.save')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function SpecialDays() {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const special = useSpecialHours(rid);
  const actions = useRestaurantActions(rid);
  const editable = can('restaurant.hours.write');
  const today = businessDay();
  const [adding, setAdding] = useState(false);
  const [date, setDate] = useState('');
  const [closed, setClosed] = useState(true);
  const [opensAt, setOpensAt] = useState('12:00');
  const [closesAt, setClosesAt] = useState('16:00');
  const [service, setService] = useState<Service>('all');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const upcoming = (special.data ?? []).filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const dateLabel = (d: string) => formatDate(`${d}T12:00:00Z`, locale);

  async function add() {
    if (!date || date < today) return setError(t('merchant.hours.dateInvalid'));
    if (!closed && opensAt === closesAt) return setError(t('merchant.hours.sameTimes'));
    setError(null);
    setBusy('add');
    try {
      await actions.addSpecial({ date, service, closed, ...(closed ? {} : { opensAt, closesAt }), ...(note.trim() ? { note: note.trim() } : {}) });
      toast.success({ title: t('merchant.hours.specialAdded', { date: dateLabel(date) }) });
      setAdding(false);
      setDate('');
      setNote('');
    } catch (err) {
      setError(merchantErrorMessage(t, err));
    } finally {
      setBusy(null);
    }
  }

  async function remove(day: SpecialDay) {
    setBusy(day.id);
    try {
      await actions.removeSpecial(day.id);
      toast.success({ title: t('merchant.hours.specialRemoved', { date: dateLabel(day.date) }) });
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="special-days" className="flex flex-col gap-4 self-start rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="special-days" className="text-h3 font-bold text-ink-900">
            {t('merchant.hours.special')}
          </h2>
          <p className="text-caption text-ink-600">{t('merchant.hours.specialNote')}</p>
        </div>
        {editable && !adding ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>
            <CalendarPlus aria-hidden />
            {t('merchant.hours.addSpecial')}
          </Button>
        ) : null}
      </div>

      {adding ? (
        <div className="flex flex-col gap-3 rounded-md border border-border-subtle bg-surface-sunken p-4">
          <FormError message={error} />
          <div className="flex flex-wrap gap-3">
            <Field label={t('merchant.hours.date')} required className="w-48">
              <Input type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={t('merchant.hours.serviceTitle')} className="w-44">
              <NativeSelect value={service} onChange={(e) => setService(e.target.value as Service)}>
                {SERVICES.map((s) => (
                  <option key={s} value={s}>
                    {t(`merchant.hours.service.${s}`)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div role="radiogroup" aria-label={t('merchant.hours.special')} className="flex flex-wrap gap-2">
            {[true, false].map((c) => (
              <Button
                key={String(c)}
                type="button"
                role="radio"
                aria-checked={closed === c}
                variant={closed === c ? 'dark' : 'outline'}
                size="sm"
                onClick={() => setClosed(c)}
              >
                {c ? t('merchant.hours.closed') : t('merchant.hours.changedHours')}
              </Button>
            ))}
          </div>
          {!closed ? (
            <div className="flex flex-wrap items-end gap-2">
              <Field label={t('merchant.hours.opens')} className="w-32">
                <TimeSelect value={opensAt} onChange={setOpensAt} className="w-full" />
              </Field>
              <Field label={t('merchant.hours.closes')} className="w-32">
                <TimeSelect closing value={closesAt} onChange={setClosesAt} className="w-full" />
              </Field>
            </div>
          ) : null}
          <Field label={t('merchant.hours.note')} optionalText={t('common.optional')}>
            <Input value={note} maxLength={200} placeholder={t('merchant.hours.notePlaceholder')} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setAdding(false);
                setError(null);
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button size="sm" loading={busy === 'add'} onClick={add}>
              {t('merchant.hours.addSpecialSave')}
            </Button>
          </div>
        </div>
      ) : null}

      {special.isPending ? (
        <Skeleton className="h-24 rounded-md" />
      ) : special.isError ? (
        <ErrorState error={special.error} onRetry={() => special.refetch()} variant="section" />
      ) : upcoming.length === 0 ? (
        <p className="text-body text-ink-600">{t('merchant.hours.noSpecial')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {upcoming.map((d) => (
            <li key={d.id} className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold text-ink-900">{dateLabel(d.date)}</p>
                <p className={cn('text-body', d.closed ? 'text-danger-ink' : 'text-ink-800')}>
                  {d.closed ? t('merchant.hours.closed') : `${hm(d.opensAt!, locale)}–${hm(d.closesAt!, locale)}`}
                  {d.service !== 'all' ? ` · ${t(`merchant.hours.service.${d.service}`)}` : ''}
                </p>
                {d.note ? <p className="text-caption text-ink-600">{d.note}</p> : null}
              </div>
              {editable ? (
                <IconButton
                  type="button"
                  size="sm"
                  label={t('merchant.hours.removeSpecial', { date: dateLabel(d.date) })}
                  disabled={busy === d.id}
                  onClick={() => void remove(d)}
                >
                  <Trash2 aria-hidden />
                </IconButton>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
