'use client';

import { useMemo, useState } from 'react';
import { BadgePercent, Copy, Pause, Play, Plus, Search, Trash2, X } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { cn } from '@/lib/cn';
import { nameOf } from '@/lib/customer/localized';
import { formatDate, formatMoney, formatNumber, formatTime } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { priceRange, useMerchantMenu, type MenuItem, type MerchantMenu } from '@/lib/merchant/menu';
import { copenhagenParts } from '@/lib/merchant/orders';
import {
  addDays,
  changeableTerms,
  daysBetween,
  emptyOfferForm,
  EVERY_DAY,
  OFFER_LIMITS,
  offerTerms,
  offerToForm,
  priceKey,
  useOfferActions,
  useOfferPreview,
  useOffers,
  type Offer,
  type OfferForm,
  type OfferPreview,
  type OfferProblem,
  type OfferWindow,
} from '@/lib/merchant/offers';
import type { Locale } from '@/i18n/config';
import type { MessageKey, Translate } from '@/i18n/translate';
import { useLocale, useT } from '@/i18n/client';
import { useDebounced } from '@/lib/use-debounced';
import { TimeSelect } from './opening-hours';

const ERRORS: Partial<Record<string, MessageKey>> = {
  OFFER_NOT_LOWER: 'merchant.offers.errors.OFFER_NOT_LOWER',
  OFFER_STARTED: 'merchant.offers.errors.OFFER_STARTED',
  OFFER_ENDED: 'merchant.offers.errors.OFFER_ENDED',
  OFFER_LIMIT: 'merchant.offers.errors.OFFER_LIMIT',
  VERSION_CONFLICT: 'merchant.offers.errors.VERSION_CONFLICT',
};

type Filter = 'all' | 'now' | 'scheduled' | 'paused' | 'ended';
const FILTERS: Filter[] = ['all', 'now', 'scheduled', 'paused', 'ended'];
const inFilter = (o: Offer, f: Filter) => f === 'all' || (f === 'now' ? o.status === 'running' || o.status === 'today' : o.status === f);

const card = 'rounded-lg border border-border-subtle bg-surface shadow-e1';
const today = () => copenhagenParts(new Date().toISOString()).day;
const noon = (day: string) => `${day}T12:00:00Z`;
/** "17.00" (da) / "17:00" (en). */
const hm = (value: string, locale: Locale) => (locale === 'da' ? value.replace(':', '.') : value);

/** "20 %" · "15,00 kr. af" · "Nye priser". */
function discountText(t: Translate, locale: Locale, o: Pick<Offer, 'kind' | 'percent' | 'amountOre'>) {
  if (o.kind === 'percent') return t('merchant.offers.percentOff', { percent: o.percent ?? 0 });
  if (o.kind === 'amount') return t('merchant.offers.amountOff', { amount: formatMoney(o.amountOre ?? 0, locale) });
  return t('merchant.offers.newPrices');
}

function weekdayName(weekday: number, locale: Locale) {
  // 1 Jan 2024 was a Monday, so ISO weekday n is 2024-01-0n.
  return new Intl.DateTimeFormat(locale === 'da' ? 'da-DK' : 'en-GB', { weekday: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2024, 0, weekday)))
    .replace('.', '');
}

/** "2. jan. 2027 – 8. jan. 2027 · fre, lør · 14.00–17.00". */
function scheduleText(t: Translate, locale: Locale, o: Pick<Offer, 'startsOn' | 'endsOn' | 'weekdays' | 'windows'>) {
  const from = formatDate(noon(o.startsOn), locale);
  return [
    o.startsOn === o.endsOn ? from : `${from} – ${formatDate(noon(o.endsOn), locale)}`,
    o.weekdays?.map((d) => weekdayName(d, locale)).join(', '),
    o.windows.length ? o.windows.map((w) => `${hm(w.from, locale)}–${hm(w.until, locale)}`).join(', ') : t('merchant.offers.allDay'),
  ]
    .filter(Boolean)
    .join(' · ');
}

type Editing = { offer: Offer | null; copy: boolean };

/** `/merchant/[rid]/marketing/offers` (F42): lower prices on chosen dishes, days and hours, without a code. */
export function OffersPage() {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const offers = useOffers(rid);
  const menu = useMerchantMenu(rid);
  const actions = useOfferActions(rid);
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);

  const shown = (offers.data ?? []).filter((o) => inFilter(o, filter));
  const newButton = (
    <Button onClick={() => setEditing({ offer: null, copy: false })}>
      <Plus aria-hidden className="size-4" />
      {t('merchant.offers.new')}
    </Button>
  );

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await actions.remove(deleting.id);
      toast.success({ title: t('merchant.offers.deleted', { name: nameOf(locale, deleting) }) });
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error, ERRORS) });
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('merchant.offers.title')} description={t('merchant.offers.intro')} actions={newButton} />
      {offers.isPending ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : offers.isError ? (
        <ErrorState error={offers.error} onRetry={() => void offers.refetch()} variant="page" />
      ) : offers.data.length === 0 ? (
        <EmptyState
          icon={<BadgePercent />}
          title={t('merchant.offers.emptyTitle')}
          body={t('merchant.offers.emptyBody')}
          action={newButton}
          className={`${card} p-6`}
        />
      ) : (
        <>
          <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
            <TabsList aria-label={t('merchant.offers.filter')}>
              {FILTERS.map((f) => (
                <TabsTrigger noPanel key={f} value={f}>
                  {t(`merchant.offers.filters.${f}`)} ({offers.data.filter((o) => inFilter(o, f)).length})
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <ul aria-label={t('merchant.offers.title')} className={`${card} divide-y divide-border-subtle`}>
            {shown.map((o) => (
              <OfferRow
                key={o.id}
                offer={o}
                onEdit={() => setEditing({ offer: o, copy: false })}
                onCopy={() => setEditing({ offer: o, copy: true })}
                onDelete={() => setDeleting(o)}
              />
            ))}
            {shown.length === 0 ? <li className="p-5 text-body text-ink-600">{t('merchant.offers.noMatch')}</li> : null}
          </ul>
        </>
      )}

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        {editing ? (
          <OfferEditor
            key={`${editing.offer?.id ?? 'new'}:${editing.copy}`}
            offer={editing.copy ? null : editing.offer}
            initial={editing.offer ? offerToForm(editing.offer, today(), editing.copy) : emptyOfferForm(today())}
            menu={menu.data}
            onCopy={() => setEditing({ offer: editing.offer, copy: true })}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent
          size="sm"
          title={t('merchant.offers.deleteTitle', { name: deleting ? nameOf(locale, deleting) : '' })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy} onClick={() => void remove()}>
                {t('merchant.offers.delete')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.offers.deleteBody')}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function OfferRow({ offer: o, onEdit, onCopy, onDelete }: { offer: Offer; onEdit: () => void; onCopy: () => void; onDelete: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const actions = useOfferActions(rid);
  const [busy, setBusy] = useState(false);
  const name = nameOf(locale, o);
  const dishes = [...new Map(o.lines.map((l) => [l.itemId, nameOf(locale, l)])).values()];
  const paused = o.status === 'paused';

  async function toggle() {
    setBusy(true);
    try {
      await actions.setPaused(o.id, !paused);
      toast.success({ title: t(paused ? 'merchant.offers.resumed' : 'merchant.offers.pausedNow', { name }) });
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error, ERRORS) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center md:px-5">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-body-lg font-bold text-ink-900">{name}</span>
          <StatusChip domain="offer" value={o.status} size="sm" />
        </p>
        <p className="tnum text-body text-ink-800">
          {discountText(t, locale, o)} · {t('merchant.offers.dishes', { count: dishes.length })}
        </p>
        <p className="truncate text-caption text-ink-600">
          {dishes.slice(0, 3).join(', ')}
          {dishes.length > 3 ? ` +${dishes.length - 3}` : ''}
        </p>
      </div>
      <div className="tnum min-w-0 text-caption text-ink-600">
        <p>{scheduleText(t, locale, o)}</p>
        {o.period ? (
          <p className="font-semibold text-ink-800">
            {o.status === 'running'
              ? t('merchant.offers.runsUntil', { when: whenText(o.period.endsAt, locale) })
              : t('merchant.offers.startsAt', { when: whenText(o.period.startsAt, locale) })}
          </p>
        ) : null}
        <p>
          {o.stats.orders
            ? t('merchant.offers.stats', {
                orders: formatNumber(o.stats.orders, locale),
                sales: formatMoney(o.stats.salesOre, locale),
                discount: formatMoney(o.stats.discountOre, locale),
              })
            : t('merchant.offers.noStats')}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1 md:justify-end">
        {o.status !== 'ended' ? (
          <>
            <Button
              size="sm"
              variant="outline"
              loading={busy}
              onClick={() => void toggle()}
              aria-label={t(paused ? 'merchant.offers.resumeOffer' : 'merchant.offers.pauseOffer', { name })}
            >
              {paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />}
              {t(paused ? 'merchant.offers.resume' : 'merchant.offers.pause')}
            </Button>
            <Button size="sm" variant="outline" onClick={onEdit} aria-label={t('merchant.offers.editOffer', { name })}>
              {t('common.edit')}
            </Button>
          </>
        ) : null}
        <IconButton size="sm" label={t('merchant.offers.copyOffer', { name })} onClick={onCopy}>
          <Copy aria-hidden />
        </IconButton>
        <IconButton size="sm" label={t('merchant.offers.deleteOffer', { name })} onClick={onDelete}>
          <Trash2 aria-hidden />
        </IconButton>
      </div>
    </li>
  );
}

/** The time alone today, with the date otherwise. An end at midnight is the end of the day before. */
function whenText(iso: string, locale: Locale) {
  const at = copenhagenParts(iso);
  if (at.time === '00:00') {
    const day = addDays(at.day, -1);
    const end = hm('24:00', locale);
    const time = locale === 'da' ? `kl. ${end}` : end;
    return day === today() ? time : `${formatDate(noon(day), locale)} ${time}`;
  }
  return at.day === today() ? formatTime(iso, locale) : `${formatDate(iso, locale)} ${formatTime(iso, locale)}`;
}

/* ---------- Editor ---------- */

/** Fields that cannot change once the offer has begun, so their problems do not matter then. */
const LOCKED: OfferProblem[] = ['items', 'tooManyItems', 'percent', 'amount', 'prices'];

const segment = (active: boolean) =>
  cn(
    'inline-flex h-11 flex-1 items-center justify-center rounded-md px-3 text-body font-semibold focus-visible:outline-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-60',
    active ? 'bg-surface text-ink-900 shadow-e1' : 'text-ink-600 hover:text-ink-900',
  );
const chip = (active: boolean) =>
  cn(
    'inline-flex h-10 min-w-10 items-center justify-center rounded-full border px-4 text-body font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
    active ? 'border-brand-700 bg-brand-50 text-ink-900' : 'border-border-subtle bg-surface text-ink-600 hover:text-ink-900',
  );
const legend = 'mb-2 text-body-lg font-semibold text-ink-900';

const QUICK_DAYS = [1, 2, 7];
const QUICK_HOURS: OfferWindow[] = [
  { from: '11:00', until: '14:00' },
  { from: '14:00', until: '17:00' },
  { from: '18:00', until: '22:00' },
];

function OfferEditor({
  offer,
  initial,
  menu,
  onCopy,
  onDone,
}: {
  /** The offer being changed; null for a new one or a copy. */
  offer: Offer | null;
  initial: OfferForm;
  menu: MerchantMenu | undefined;
  onCopy: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const actions = useOfferActions(rid);
  const [form, setForm] = useState(initial);
  const [showProblems, setShowProblems] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const begun = offer?.begun ?? false;
  const patch = (p: Partial<OfferForm>) => setForm((f) => ({ ...f, ...p }));

  const items = useMemo(() => new Map((menu?.categories ?? []).flatMap((c) => c.items).map((i) => [i.id, i] as const)), [menu]);
  const { terms, problems: found } = useMemo(() => offerTerms(form, items), [form, items]);
  const problems = begun ? found.filter((p) => !LOCKED.includes(p)) : found;
  const past = !begun && form.startsOn < today() && form.startsOn !== offer?.startsOn;

  // The preview follows the form once it is complete and has been still for a moment.
  const ready = found.length === 0 ? JSON.stringify({ ...terms, ...(offer ? { offerId: offer.id } : {}) }) : null;
  const settled = useDebounced(ready, 400);
  const preview = useOfferPreview(
    rid,
    useMemo(() => (settled ? JSON.parse(settled) : null), [settled]),
  );

  const wrong = (p: OfferProblem) => (showProblems && problems.includes(p) ? t(`merchant.offers.problems.${p}`) : undefined);
  const length = form.startsOn && form.endsOn >= form.startsOn ? daysBetween(form.startsOn, form.endsOn) : 0;

  async function save() {
    if (problems.length || past || !form.nameDa.trim()) {
      setShowProblems(true);
      setFormError(t('merchant.offers.problems.fix'));
      return;
    }
    setBusy(true);
    setFormError(null);
    const names = { nameDa: form.nameDa.trim(), nameEn: form.nameEn.trim() || null };
    const shared = { ...names, combineWithCoupons: form.combineWithCoupons };
    try {
      if (offer) await actions.update(offer.id, { ...shared, ...(begun ? changeableTerms(terms) : terms), version: offer.version });
      else await actions.create({ ...shared, ...terms });
      toast.success({ title: t(offer ? 'merchant.offers.saved' : 'merchant.offers.created', { name: names.nameDa }) });
      onDone();
    } catch (error) {
      setFormError(merchantErrorMessage(t, error, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      className="max-w-2xl"
      title={offer ? t('merchant.offers.editTitle', { name: nameOf(locale, offer) }) : t('merchant.offers.newTitle')}
      description={t('merchant.offers.funded')}
      footer={
        <Button className="ml-auto" loading={busy} disabled={!menu} onClick={() => void save()}>
          {offer ? t('common.save') : t('merchant.offers.create')}
        </Button>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-7"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <FormError message={formError} />
        {begun ? (
          <Alert
            tone="info"
            action={
              <Button type="button" size="sm" variant="outline" onClick={onCopy}>
                {t('merchant.offers.copy')}
              </Button>
            }
          >
            {t('merchant.offers.begunNote')}
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('merchant.offers.nameDa')}
            hint={t('merchant.offers.nameHint')}
            required
            error={showProblems && !form.nameDa.trim() ? t('merchant.offers.problems.name') : undefined}
          >
            <Input value={form.nameDa} maxLength={80} placeholder={t('merchant.offers.namePlaceholder')} onChange={(e) => patch({ nameDa: e.target.value })} />
          </Field>
          <Field label={t('merchant.menu.nameEn')} optionalText={t('common.optional')}>
            <Input value={form.nameEn} maxLength={80} onChange={(e) => patch({ nameEn: e.target.value })} />
          </Field>
        </div>

        <fieldset disabled={begun} className="min-w-0">
          <legend className={legend}>{t('merchant.offers.stepItems')}</legend>
          {begun ? (
            <LockedItems offer={offer!} />
          ) : !menu ? (
            <Skeleton className="h-48" />
          ) : (
            <ItemPicker menu={menu} chosen={form.itemIds} onChange={(itemIds) => patch({ itemIds })} error={wrong('items') ?? wrong('tooManyItems')} />
          )}
        </fieldset>

        <fieldset disabled={begun} className="flex min-w-0 flex-col gap-3">
          <legend className={legend}>{t('merchant.offers.stepDiscount')}</legend>
          <div role="radiogroup" aria-label={t('merchant.offers.stepDiscount')} className="flex gap-1 rounded-lg bg-surface-sunken p-1">
            {(['percent', 'amount', 'price'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={form.kind === kind}
                className={segment(form.kind === kind)}
                onClick={() => patch({ kind })}
              >
                {t(`merchant.offers.kinds.${kind}`)}
              </button>
            ))}
          </div>
          {form.kind === 'percent' ? (
            <Field label={t('merchant.offers.percent')} hint={t('merchant.offers.percentHint')} error={wrong('percent')} required>
              <div className="w-32">
                <Input
                  inputMode="numeric"
                  maxLength={2}
                  value={form.percent}
                  onChange={(e) => patch({ percent: e.target.value })}
                  trailing={<span className="text-body">%</span>}
                />
              </div>
            </Field>
          ) : form.kind === 'amount' ? (
            <Field label={t('merchant.offers.amount')} hint={t('merchant.offers.amountHint')} error={wrong('amount')} required>
              <div className="w-40">
                <Input
                  inputMode="decimal"
                  value={form.amount}
                  onChange={(e) => patch({ amount: e.target.value })}
                  trailing={<span className="text-body">kr.</span>}
                />
              </div>
            </Field>
          ) : (
            <PriceInputs
              items={form.itemIds.map((id) => items.get(id)).filter((i): i is MenuItem => !!i)}
              prices={form.prices}
              onChange={(key, value) => setForm((f) => ({ ...f, prices: { ...f.prices, [key]: value } }))}
              error={wrong('prices')}
            />
          )}
          <p className="text-caption text-ink-600">{t('merchant.offers.extrasNote')}</p>
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-3">
          <legend className={legend}>{t('merchant.offers.stepDays')}</legend>
          <div className="flex flex-wrap gap-2">
            {QUICK_DAYS.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={length === n}
                className={chip(length === n)}
                onClick={() => patch({ endsOn: addDays(form.startsOn || today(), n - 1), startsOn: form.startsOn || today() })}
              >
                {t('merchant.offers.days', { count: n })}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('merchant.offers.startsOn')} error={past ? t('merchant.offers.problems.past') : undefined} required>
              <Input
                type="date"
                min={begun ? undefined : today()}
                disabled={begun}
                value={form.startsOn}
                // The offer keeps its length when it moves.
                onChange={(e) => patch({ startsOn: e.target.value, ...(length && e.target.value ? { endsOn: addDays(e.target.value, length - 1) } : {}) })}
              />
            </Field>
            <Field
              label={t('merchant.offers.endsOn')}
              hint={length ? t('merchant.offers.lasts', { count: length }) : undefined}
              error={problems.includes('tooLong') ? t('merchant.offers.problems.tooLong', { days: OFFER_LIMITS.maxDays }) : wrong('dates')}
              required
            >
              <Input type="date" min={form.startsOn || undefined} value={form.endsOn} onChange={(e) => patch({ endsOn: e.target.value })} />
            </Field>
          </div>
          <div role="group" aria-label={t('merchant.offers.weekdays')} className="flex flex-col gap-2">
            <p className="text-caption font-semibold text-ink-900">{t('merchant.offers.weekdays')}</p>
            <div className="flex flex-wrap gap-2">
              {EVERY_DAY.map((d) => {
                const on = form.weekdays.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    className={cn(chip(on), 'px-3')}
                    onClick={() => patch({ weekdays: on ? form.weekdays.filter((x) => x !== d) : [...form.weekdays, d] })}
                  >
                    {weekdayName(d, locale)}
                  </button>
                );
              })}
            </div>
            {problems.includes('weekdays') ? <p className="text-caption text-danger-ink">{t('merchant.offers.problems.weekdays')}</p> : null}
          </div>
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-3">
          <legend className={legend}>{t('merchant.offers.stepHours')}</legend>
          <div role="radiogroup" aria-label={t('merchant.offers.stepHours')} className="flex gap-1 rounded-lg bg-surface-sunken p-1">
            {[true, false].map((allDay) => (
              <button
                key={String(allDay)}
                type="button"
                role="radio"
                aria-checked={form.allDay === allDay}
                className={segment(form.allDay === allDay)}
                onClick={() => patch({ allDay })}
              >
                {t(allDay ? 'merchant.offers.allDay' : 'merchant.offers.certainHours')}
              </button>
            ))}
          </div>
          {!form.allDay ? <HoursInput windows={form.windows} onChange={(windows) => patch({ windows })} error={problems.includes('windows')} /> : null}
          <p className="text-caption text-ink-600">{t('merchant.offers.hoursNote')}</p>
        </fieldset>

        <Switch
          label={t('merchant.offers.combine')}
          description={t('merchant.offers.combineHint')}
          checked={form.combineWithCoupons}
          onCheckedChange={(combineWithCoupons) => patch({ combineWithCoupons })}
        />

        <section aria-labelledby="offer-preview" className="flex flex-col gap-3 rounded-lg bg-surface-sunken p-4">
          <h3 id="offer-preview" className="text-body-lg font-semibold text-ink-900">
            {t('merchant.offers.preview')}
          </h3>
          {!ready ? (
            <p className="text-body text-ink-600">{t('merchant.offers.previewWaiting')}</p>
          ) : preview.isError ? (
            <p className="text-body text-danger-ink">{merchantErrorMessage(t, preview.error, ERRORS)}</p>
          ) : !preview.data ? (
            <Skeleton className="h-24" />
          ) : (
            <Preview preview={preview.data} form={form} terms={terms} stale={preview.isPlaceholderData || settled !== ready} />
          )}
        </section>
        <button type="submit" hidden />
      </form>
    </SheetContent>
  );
}

const fold = (s: string) => s.toLocaleLowerCase('da');

/** Dishes by category; ticking a category takes all of its dishes. */
function ItemPicker({ menu, chosen, onChange, error }: { menu: MerchantMenu; chosen: string[]; onChange: (ids: string[]) => void; error?: string }) {
  const t = useT();
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const picked = new Set(chosen);
  const q = fold(query.trim());
  const matches = (i: MenuItem) => !q || fold(`${i.nameDa} ${i.nameEn ?? ''}`).includes(q);
  const groups = menu.categories
    .map((c) => ({ category: c, items: q && fold(nameOf(locale, c)).includes(q) ? c.items : c.items.filter(matches) }))
    .filter((g) => g.items.length);

  const setAll = (items: MenuItem[], on: boolean) => {
    const ids = new Set(items.map((i) => i.id));
    onChange([...chosen.filter((id) => !ids.has(id)), ...(on ? ids : [])]);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input
          type="search"
          className="w-full sm:w-72"
          leading={<Search />}
          aria-label={t('merchant.offers.searchItems')}
          placeholder={t('merchant.offers.searchItems')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          // Enter searches; it must not save the offer.
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
        />
        <p className="text-caption font-semibold text-ink-800" aria-live="polite">
          {t('merchant.offers.chosen', { count: chosen.length })}
        </p>
      </div>
      {error ? (
        <p role="alert" className="text-caption font-semibold text-danger-ink">
          {error}
        </p>
      ) : null}
      <div className={cn('max-h-80 overflow-y-auto rounded-md border', error ? 'border-danger' : 'border-border-subtle')}>
        {groups.length === 0 ? <p className="p-4 text-body text-ink-600">{t('merchant.offers.noItems')}</p> : null}
        {groups.map(({ category, items }) => {
          const n = items.filter((i) => picked.has(i.id)).length;
          return (
            <section key={category.id} className="border-b border-border-subtle last:border-0">
              <div className="sticky top-0 z-10 bg-surface-sunken px-3 py-2 font-semibold">
                <Checkbox
                  label={t('merchant.offers.wholeCategory', { name: nameOf(locale, category), count: items.length })}
                  checked={n === 0 ? false : n === items.length ? true : 'indeterminate'}
                  onCheckedChange={() => setAll(items, n !== items.length)}
                />
              </div>
              <ul className="divide-y divide-border-subtle">
                {items.map((item) => {
                  const price = priceRange(item);
                  return (
                    <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2">
                      <Checkbox label={nameOf(locale, item)} checked={picked.has(item.id)} onCheckedChange={(on) => setAll([item], on === true)} />
                      <span className="tnum shrink-0 text-caption text-ink-600">
                        {price.min === price.max ? formatMoney(price.min, locale) : `${formatMoney(price.min, locale)} – ${formatMoney(price.max, locale)}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <p className="text-caption text-ink-600">{t('merchant.offers.itemsNote')}</p>
    </div>
  );
}

function LockedItems({ offer }: { offer: Offer }) {
  const locale = useLocale();
  return (
    <ul className="tnum max-h-60 divide-y divide-border-subtle overflow-y-auto rounded-md border border-border-subtle text-body text-ink-800">
      {offer.lines.map((l) => (
        <li key={priceKey(l.itemId, l.variantId)} className="flex justify-between gap-3 px-3 py-2">
          <span>{lineName(l, locale)}</span>
          <span className="shrink-0">{formatMoney(l.offerPriceOre ?? l.normalPriceOre, locale)}</span>
        </li>
      ))}
    </ul>
  );
}

type Line = Offer['lines'][number];
const lineName = (l: Line, locale: Locale) =>
  nameOf(locale, l) + (l.variantId ? ` · ${nameOf(locale, { nameDa: l.variantNameDa, nameEn: l.variantNameEn })}` : '');

function PriceInputs({
  items,
  prices,
  onChange,
  error,
}: {
  items: MenuItem[];
  prices: Record<string, string>;
  onChange: (key: string, value: string) => void;
  error?: string;
}) {
  const t = useT();
  const locale = useLocale();
  if (!items.length) return <p className="text-body text-ink-600">{t('merchant.offers.pickFirst')}</p>;
  const rows = items.flatMap((item) =>
    item.variants.length
      ? item.variants.map((v) => ({ key: priceKey(item.id, v.id), name: `${nameOf(locale, item)} · ${nameOf(locale, v)}`, ore: v.priceOre }))
      : [{ key: priceKey(item.id), name: nameOf(locale, item), ore: priceRange(item).min }],
  );
  return (
    <div className="flex flex-col gap-2">
      <ul className={cn('max-h-80 divide-y divide-border-subtle overflow-y-auto rounded-md border', error ? 'border-danger' : 'border-border-subtle')}>
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-3 px-3 py-2">
            <span className="min-w-0 flex-1 text-body text-ink-900">
              {r.name}
              <span className="tnum block text-caption text-ink-600">{t('merchant.offers.normalPrice', { price: formatMoney(r.ore, locale) })}</span>
            </span>
            <div className="w-32 shrink-0">
              <Input
                inputMode="decimal"
                aria-label={t('merchant.offers.priceFor', { name: r.name })}
                value={prices[r.key] ?? ''}
                onChange={(e) => onChange(r.key, e.target.value)}
                trailing={<span className="text-body">kr.</span>}
              />
            </div>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="text-caption font-semibold text-danger-ink">
          {error}
        </p>
      ) : null}
      <p className="text-caption text-ink-600">{t('merchant.offers.pricesHint')}</p>
    </div>
  );
}

function HoursInput({ windows, onChange, error }: { windows: OfferWindow[]; onChange: (w: OfferWindow[]) => void; error: boolean }) {
  const t = useT();
  const locale = useLocale();
  const set = (i: number, p: Partial<OfferWindow>) => onChange(windows.map((w, n) => (n === i ? { ...w, ...p } : w)));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {QUICK_HOURS.map((h) => {
          const on = windows.length === 1 && windows[0]!.from === h.from && windows[0]!.until === h.until;
          return (
            <button key={h.from} type="button" aria-pressed={on} className={cn(chip(on), 'tnum')} onClick={() => onChange([h])}>
              {hm(h.from, locale)}–{hm(h.until, locale)}
            </button>
          );
        })}
      </div>
      {windows.map((w, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <TimeSelect
            value={w.from}
            aria-label={t('merchant.offers.fromN', { n: i + 1 })}
            aria-invalid={error || undefined}
            onChange={(from) => set(i, { from })}
          />
          <span aria-hidden className="text-ink-600">
            –
          </span>
          <TimeSelect
            closing
            value={w.until}
            aria-label={t('merchant.offers.untilN', { n: i + 1 })}
            aria-invalid={error || undefined}
            onChange={(until) => set(i, { until })}
          />
          {w.until < w.from ? <span className="text-caption text-ink-600">{t('merchant.offers.nextDay')}</span> : null}
          {windows.length > 1 ? (
            <IconButton
              type="button"
              size="sm"
              label={t('merchant.offers.removeHours', { n: i + 1 })}
              onClick={() => onChange(windows.filter((_, n) => n !== i))}
            >
              <X aria-hidden />
            </IconButton>
          ) : null}
        </div>
      ))}
      {error ? (
        <p role="alert" className="text-caption font-semibold text-danger-ink">
          {t('merchant.offers.problems.windows')}
        </p>
      ) : null}
      {windows.length < OFFER_LIMITS.maxWindows ? (
        <Button type="button" size="sm" variant="outline" className="self-start" onClick={() => onChange([...windows, { from: '18:00', until: '22:00' }])}>
          <Plus aria-hidden className="size-4" />
          {t('merchant.offers.addHours')}
        </Button>
      ) : null}
    </div>
  );
}

/** What customers will see, and what to know before saving. */
function Preview({
  preview: p,
  form,
  terms,
  stale,
}: {
  preview: OfferPreview;
  form: OfferForm;
  terms: Pick<Offer, 'startsOn' | 'endsOn' | 'kind'> & {
    weekdays?: number[] | null;
    windows?: OfferWindow[];
    percent?: number | null;
    amountOre?: number | null;
  };
  stale: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const name = (locale === 'en' && form.nameEn.trim()) || form.nameDa.trim();
  const dishes = new Set(p.lines.map((l) => l.itemId)).size;
  const lowered = p.lines.filter((l) => l.offerPriceOre !== null);
  const notLowered = p.lines.length - lowered.length;
  const [openedAt] = useState(() => Date.now());

  return (
    <div className={cn('flex flex-col gap-3', stale && 'opacity-60')} aria-busy={stale}>
      <p className="tnum text-body text-ink-900">
        <span className="font-semibold">
          {discountText(t, locale, { kind: terms.kind, percent: terms.percent ?? null, amountOre: terms.amountOre ?? null })} ·{' '}
          {t('merchant.offers.dishes', { count: dishes })}
        </span>
        <br />
        {scheduleText(t, locale, { startsOn: terms.startsOn, endsOn: terms.endsOn, weekdays: terms.weekdays ?? null, windows: terms.windows ?? [] })}
      </p>
      {p.first ? (
        <p className="tnum text-caption text-ink-600">
          {Date.parse(p.first.startsAt) <= openedAt
            ? t('merchant.offers.runsAtOnce', { until: whenText(p.first.endsAt, locale) })
            : t('merchant.offers.firstRun', { from: whenText(p.first.startsAt, locale), until: whenText(p.first.endsAt, locale) })}
        </p>
      ) : (
        <Alert tone="danger">{t('merchant.offers.neverRuns')}</Alert>
      )}
      <ul className="max-h-72 divide-y divide-border-subtle overflow-y-auto rounded-md border border-border-subtle bg-surface">
        {p.lines.map((l) => (
          <li key={priceKey(l.itemId, l.variantId)} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
            <span className="flex min-w-0 flex-wrap items-center gap-2 text-body text-ink-900">
              {lineName(l, locale)}
              {l.offerPriceOre !== null ? (
                <Badge tone="danger" size="sm">
                  {name || t('merchant.offers.badge')}
                </Badge>
              ) : null}
            </span>
            {l.offerPriceOre !== null ? (
              <span className="tnum shrink-0 text-body">
                <span className="font-semibold text-ink-900">{formatMoney(l.offerPriceOre, locale)}</span>
                {l.beforePriceOre !== null ? (
                  <s className="ml-2 text-caption text-ink-500">
                    <span className="sr-only">{t('merchant.offers.before')} </span>
                    {formatMoney(l.beforePriceOre, locale)}
                  </s>
                ) : null}
              </span>
            ) : (
              <span className="text-caption font-semibold text-danger-ink">
                {t('merchant.offers.notLower', { price: formatMoney(l.normalPriceOre, locale) })}
              </span>
            )}
          </li>
        ))}
      </ul>
      {notLowered && !lowered.length ? <Alert tone="danger">{t('merchant.offers.errors.OFFER_NOT_LOWER')}</Alert> : null}
      {p.warnings.map((w, i) => (
        <Alert key={i} tone="warning">
          {warningText(t, locale, w)}
        </Alert>
      ))}
    </div>
  );
}

function warningText(t: Translate, locale: Locale, w: OfferPreview['warnings'][number]): string {
  switch (w.code) {
    case 'OVERLAPS':
      return t('merchant.offers.warnings.overlaps', { names: w.offers.map((o) => nameOf(locale, o)).join(', ') });
    case 'CLOSED':
      return w.all
        ? t('merchant.offers.warnings.closedAll')
        : t('merchant.offers.warnings.closed', { dates: w.dates.map((d) => formatDate(noon(d), locale)).join(', ') });
    case 'NO_BEFORE_PRICE':
      return t(w.reason === 'HISTORY' ? 'merchant.offers.warnings.noHistory' : 'merchant.offers.warnings.notLowerThanBefore', { count: w.itemIds.length });
    case 'BEFORE_PRICE_ENDS':
      return t('merchant.offers.warnings.beforeEnds', { date: formatDate(noon(w.date), locale) });
  }
}
