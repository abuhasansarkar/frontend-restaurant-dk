'use client';

import { useMemo, useState } from 'react';
import { Plus, Search, TicketPercent } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import {
  COUPON_LIMITS,
  couponDiscountOre,
  useCouponActions,
  useCoupons,
  type Coupon,
  type CouponCreateBody,
  type CouponUpdateBody,
} from '@/lib/merchant/coupons';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { kroner, parseKroner } from '@/lib/merchant/money';
import { copenhagenInstant, copenhagenParts } from '@/lib/merchant/orders';
import type { MessageKey } from '@/i18n/translate';
import { useLocale, useT } from '@/i18n/client';
import { TimeSelect } from './opening-hours';

const ERRORS: Partial<Record<string, MessageKey>> = {
  COUPON_CODE_TAKEN: 'merchant.coupons.errors.COUPON_CODE_TAKEN',
  VERSION_CONFLICT: 'merchant.coupons.errors.VERSION_CONFLICT',
};

type Filter = 'all' | 'live' | 'scheduled' | 'ended' | 'inactive';
const FILTERS: Filter[] = ['all', 'live', 'scheduled', 'ended', 'inactive'];
const inFilter = (c: Coupon, f: Filter) => f === 'all' || (f === 'ended' ? c.status === 'expired' || c.status === 'used_up' : c.status === f);

const card = 'rounded-lg border border-border-subtle bg-surface shadow-e1';
const EXAMPLE_SUBTOTAL = 20_000;

/** `/merchant/[rid]/marketing/coupons` (M12). */
export function CouponsPage() {
  const t = useT();
  const { rid } = useMerchant();
  const coupons = useCoupons(rid);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toUpperCase();
    return (coupons.data ?? []).filter((c) => inFilter(c, filter) && (!q || c.code.includes(q)));
  }, [coupons.data, filter, query]);

  const newButton = (
    <Button onClick={() => setEditing('new')}>
      <Plus aria-hidden className="size-4" />
      {t('merchant.coupons.new')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('merchant.coupons.title')} description={t('merchant.coupons.intro')} actions={newButton} />
      {coupons.isPending ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : coupons.isError ? (
        <ErrorState error={coupons.error} onRetry={() => void coupons.refetch()} variant="page" />
      ) : coupons.data.length === 0 ? (
        <EmptyState
          icon={<TicketPercent />}
          title={t('merchant.coupons.emptyTitle')}
          body={t('merchant.coupons.emptyBody')}
          action={newButton}
          className={`${card} p-6`}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
              <TabsList aria-label={t('merchant.coupons.filter')}>
                {FILTERS.map((f) => (
                  <TabsTrigger noPanel key={f} value={f}>
                    {t(`merchant.coupons.filters.${f}`)} ({coupons.data.filter((c) => inFilter(c, f)).length})
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Input
              type="search"
              className="w-full sm:w-64"
              leading={<Search />}
              aria-label={t('merchant.coupons.search')}
              placeholder={t('merchant.coupons.search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <ul aria-label={t('merchant.coupons.title')} className={`${card} divide-y divide-border-subtle`}>
            {shown.map((c) => (
              <CouponRow key={c.id} coupon={c} onEdit={() => setEditing(c)} />
            ))}
            {shown.length === 0 ? <li className="p-5 text-body text-ink-600">{t('merchant.coupons.noMatch')}</li> : null}
          </ul>
        </>
      )}
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        {editing !== null ? (
          <CouponEditor
            key={editing === 'new' ? 'new' : `${editing.id}:${editing.version}`}
            coupon={editing === 'new' ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

function discountText(t: ReturnType<typeof useT>, locale: ReturnType<typeof useLocale>, c: Pick<Coupon, 'type' | 'amountOre' | 'percent' | 'maxDiscountOre'>) {
  if (c.type === 'fixed') return formatMoney(c.amountOre ?? 0, locale);
  return c.maxDiscountOre
    ? t('merchant.coupons.percentCapped', { percent: c.percent ?? 0, max: formatMoney(c.maxDiscountOre, locale) })
    : t('merchant.coupons.percent', { percent: c.percent ?? 0 });
}

function validityText(t: ReturnType<typeof useT>, locale: ReturnType<typeof useLocale>, c: Coupon) {
  if (c.validFrom && c.validUntil) return t('merchant.coupons.validRange', { from: formatDate(c.validFrom, locale), to: formatDate(c.validUntil, locale) });
  if (c.validFrom) return t('merchant.coupons.validFrom', { from: formatDate(c.validFrom, locale) });
  if (c.validUntil) return t('merchant.coupons.validUntil', { to: formatDate(c.validUntil, locale) });
  return t('merchant.coupons.validAlways');
}

function CouponRow({ coupon: c, onEdit }: { coupon: Coupon; onEdit: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const actions = useCouponActions(rid);
  const [busy, setBusy] = useState(false);
  const conditions = [
    c.minSubtotalOre ? t('merchant.coupons.minShort', { amount: formatMoney(c.minSubtotalOre, locale) }) : null,
    c.firstOrderOnly ? t('merchant.coupons.firstOrderShort') : null,
    c.fulfilment !== 'any' ? t(`merchant.coupons.fulfilment.${c.fulfilment}`) : null,
    c.perCustomerLimit ? t('merchant.coupons.perCustomerShort', { count: c.perCustomerLimit }) : null,
  ].filter(Boolean);
  const usage = c.usageLimit ? Math.min(100, (c.usedCount / c.usageLimit) * 100) : null;

  async function toggle(on: boolean) {
    setBusy(true);
    try {
      await actions.setActive(c.id, on);
      toast.success({ title: t(on ? 'merchant.coupons.activated' : 'merchant.coupons.deactivated', { code: c.code }) });
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error, ERRORS) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem_auto] md:items-center md:px-5">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-body-lg font-bold text-ink-900">{c.code}</span>
          <StatusChip domain="coupon" value={c.status} size="sm" />
        </p>
        <p className="tnum text-body text-ink-800">{discountText(t, locale, c)}</p>
      </div>
      <div className="min-w-0 text-caption text-ink-600">
        <p>{validityText(t, locale, c)}</p>
        {conditions.length ? <p>{conditions.join(' · ')}</p> : null}
      </div>
      <div className="flex flex-col gap-1">
        <p className="tnum text-caption text-ink-600">
          {c.usageLimit ? t('merchant.coupons.used', { used: c.usedCount, limit: c.usageLimit }) : t('merchant.coupons.usedUnlimited', { used: c.usedCount })}
        </p>
        {usage !== null ? (
          <div
            role="progressbar"
            aria-label={t('merchant.coupons.usage', { code: c.code })}
            aria-valuemin={0}
            aria-valuemax={c.usageLimit!}
            aria-valuenow={c.usedCount}
            className="h-1.5 overflow-hidden rounded-full bg-surface-sunken"
          >
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${usage}%` }} />
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-3 md:justify-end">
        <Switch aria-label={t('merchant.coupons.activeLabel', { code: c.code })} checked={c.active} disabled={busy} onCheckedChange={(on) => void toggle(on)} />
        <Button size="sm" variant="outline" onClick={onEdit} aria-label={t('merchant.coupons.editCoupon', { code: c.code })}>
          {t('common.edit')}
        </Button>
      </div>
    </li>
  );
}

/* ---------- Editor ---------- */

interface Form {
  code: string;
  type: 'fixed' | 'percent';
  amount: string;
  percent: string;
  maxDiscount: string;
  minSubtotal: string;
  fromDay: string;
  fromTime: string;
  untilDay: string;
  untilTime: string;
  usageLimit: string;
  perCustomer: string;
  firstOrderOnly: boolean;
  fulfilment: 'any' | 'delivery' | 'pickup';
  active: boolean;
}

function initialForm(c: Coupon | null): Form {
  const from = c?.validFrom ? copenhagenParts(c.validFrom) : null;
  const until = c?.validUntil ? copenhagenParts(c.validUntil) : null;
  return {
    code: c?.code ?? '',
    type: c?.type ?? 'percent',
    amount: c?.amountOre ? kroner(c.amountOre) : '',
    percent: c?.percent ? String(c.percent) : '',
    maxDiscount: c?.maxDiscountOre ? kroner(c.maxDiscountOre) : '',
    minSubtotal: c ? kroner(c.minSubtotalOre) : '0,00',
    fromDay: from?.day ?? '',
    fromTime: from?.time ?? '00:00',
    untilDay: until?.day ?? '',
    untilTime: until?.time ?? '23:45',
    usageLimit: c?.usageLimit ? String(c.usageLimit) : '',
    perCustomer: c?.perCustomerLimit ? String(c.perCustomerLimit) : '1',
    firstOrderOnly: c?.firstOrderOnly ?? false,
    fulfilment: c?.fulfilment ?? 'any',
    active: c?.active ?? true,
  };
}

type Errors = Partial<Record<'code' | 'amount' | 'percent' | 'maxDiscount' | 'minSubtotal' | 'until' | 'usageLimit' | 'perCustomer', string>>;

const intOrNull = (s: string) => (s.trim() === '' ? null : /^\d+$/.test(s.trim()) ? Number(s) : NaN);

function CouponEditor({ coupon, onDone }: { coupon: Coupon | null; onDone: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const actions = useCouponActions(rid);
  const [form, setForm] = useState(() => initialForm(coupon));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  // Live example on 200 kr. of food.
  const preview = {
    type: form.type,
    amountOre: form.type === 'fixed' ? parseKroner(form.amount) : null,
    percent: form.type === 'percent' ? Number(form.percent) || null : null,
    maxDiscountOre: form.type === 'percent' && form.maxDiscount.trim() ? parseKroner(form.maxDiscount) : null,
  };
  const exampleDiscount = couponDiscountOre(preview, EXAMPLE_SUBTOTAL);

  function validate() {
    const e: Errors = {};
    const code = form.code.trim().toUpperCase();
    if (!COUPON_LIMITS.code.test(code)) e.code = t('merchant.coupons.errors.code');
    const amount = parseKroner(form.amount);
    if (form.type === 'fixed' && (amount === null || amount < 1 || amount > COUPON_LIMITS.maxAmountOre)) e.amount = t('merchant.coupons.errors.amount');
    const percent = intOrNull(form.percent);
    if (form.type === 'percent' && !(percent !== null && percent >= 1 && percent <= 100)) e.percent = t('merchant.coupons.errors.percent');
    const maxDiscount = form.maxDiscount.trim() ? parseKroner(form.maxDiscount) : null;
    if (form.type === 'percent' && form.maxDiscount.trim() && (maxDiscount === null || maxDiscount < 1 || maxDiscount > COUPON_LIMITS.maxAmountOre))
      e.maxDiscount = t('merchant.coupons.errors.amount');
    const minSubtotal = parseKroner(form.minSubtotal || '0');
    if (minSubtotal === null || minSubtotal > COUPON_LIMITS.maxMinSubtotalOre) e.minSubtotal = t('merchant.coupons.errors.minSubtotal');
    const validFrom = form.fromDay ? copenhagenInstant(form.fromDay, form.fromTime) : null;
    const validUntil = form.untilDay ? copenhagenInstant(form.untilDay, form.untilTime) : null;
    if (validFrom && validUntil && validFrom >= validUntil) e.until = t('merchant.coupons.errors.until');
    const usageLimit = intOrNull(form.usageLimit);
    if (Number.isNaN(usageLimit) || (usageLimit !== null && (usageLimit < 1 || usageLimit > COUPON_LIMITS.maxUsage)))
      e.usageLimit = t('merchant.coupons.errors.limit');
    const perCustomer = intOrNull(form.perCustomer);
    if (Number.isNaN(perCustomer) || (perCustomer !== null && (perCustomer < 1 || perCustomer > COUPON_LIMITS.maxPerCustomer)))
      e.perCustomer = t('merchant.coupons.errors.perCustomer');
    else if (perCustomer !== null && usageLimit !== null && perCustomer > usageLimit) e.perCustomer = t('merchant.coupons.errors.perCustomerAbove');
    setErrors(e);
    if (Object.keys(e).length) return null;
    return {
      code,
      type: form.type,
      ...(form.type === 'fixed' ? { amountOre: amount! } : { percent: percent!, maxDiscountOre: maxDiscount }),
      minSubtotalOre: minSubtotal!,
      validFrom,
      validUntil,
      usageLimit,
      perCustomerLimit: perCustomer,
      firstOrderOnly: form.firstOrderOnly,
      fulfilment: form.fulfilment,
    };
  }

  async function save() {
    const v = validate();
    if (!v) return;
    setBusy(true);
    setFormError(null);
    try {
      if (!coupon) {
        await actions.create({ ...v, active: form.active } as CouponCreateBody);
        toast.success({ title: t('merchant.coupons.created', { code: v.code }) });
      } else {
        // Only what changed; switching type sends the new kind's fields.
        const body: Record<string, unknown> = { version: coupon.version };
        const before: Record<string, unknown> = {
          code: coupon.code,
          type: coupon.type,
          amountOre: coupon.amountOre,
          percent: coupon.percent,
          maxDiscountOre: coupon.maxDiscountOre,
          minSubtotalOre: coupon.minSubtotalOre,
          validFrom: coupon.validFrom ? new Date(coupon.validFrom).toISOString() : null,
          validUntil: coupon.validUntil ? new Date(coupon.validUntil).toISOString() : null,
          usageLimit: coupon.usageLimit,
          perCustomerLimit: coupon.perCustomerLimit,
          firstOrderOnly: coupon.firstOrderOnly,
          fulfilment: coupon.fulfilment,
        };
        for (const [k, value] of Object.entries(v)) if (before[k] !== value || (k === 'type' && v.type !== coupon.type)) body[k] = value;
        if (Object.keys(body).length > 1) await actions.update(coupon.id, body as CouponUpdateBody);
        toast.success({ title: t('merchant.coupons.saved', { code: v.code }) });
      }
      onDone();
    } catch (error) {
      setFormError(merchantErrorMessage(t, error, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!coupon) return;
    setBusy(true);
    try {
      await actions.remove(coupon.id);
      toast.success({ title: t('merchant.coupons.deleted', { code: coupon.code }) });
      onDone();
    } catch (error) {
      setFormError(merchantErrorMessage(t, error, ERRORS));
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  const segment = (active: boolean) =>
    cn(
      'inline-flex h-11 flex-1 items-center justify-center rounded-md px-3 text-body font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
      active ? 'bg-surface text-ink-900 shadow-e1' : 'text-ink-600 hover:text-ink-900',
    );

  return (
    <SheetContent
      className="max-w-lg"
      title={coupon ? t('merchant.coupons.editTitle', { code: coupon.code }) : t('merchant.coupons.newTitle')}
      description={t('merchant.coupons.funded')}
      footer={
        <>
          {coupon ? (
            <Button variant="ghost" className="text-danger-ink" disabled={busy} onClick={() => setConfirmDelete(true)}>
              {t('merchant.coupons.delete')}
            </Button>
          ) : null}
          <Button className="ml-auto" loading={busy} onClick={() => void save()}>
            {coupon ? t('common.save') : t('merchant.coupons.create')}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <FormError message={formError} />
        {coupon && coupon.usedCount > 0 ? <Alert tone="info">{t('merchant.coupons.snapshotNote', { count: coupon.usedCount })}</Alert> : null}
        <Field label={t('merchant.coupons.code')} hint={t('merchant.coupons.codeHint')} error={errors.code} required>
          <Input
            className="font-mono uppercase"
            maxLength={32}
            autoCapitalize="characters"
            spellCheck={false}
            value={form.code}
            onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
          />
        </Field>

        <div role="radiogroup" aria-label={t('merchant.coupons.type')} className="flex gap-1 rounded-lg bg-surface-sunken p-1">
          {(['percent', 'fixed'] as const).map((type) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={form.type === type}
              className={segment(form.type === type)}
              onClick={() => set('type', type)}
            >
              {t(`merchant.coupons.types.${type}`)}
            </button>
          ))}
        </div>

        {form.type === 'percent' ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('merchant.coupons.percentLabel')} error={errors.percent} required>
              <Input
                inputMode="numeric"
                value={form.percent}
                onChange={(e) => set('percent', e.target.value)}
                trailing={<span className="text-body">%</span>}
              />
            </Field>
            <Field label={t('merchant.coupons.maxDiscount')} hint={t('merchant.coupons.maxDiscountHint')} error={errors.maxDiscount}>
              <Input
                inputMode="decimal"
                value={form.maxDiscount}
                onChange={(e) => set('maxDiscount', e.target.value)}
                trailing={<span className="text-body">kr.</span>}
              />
            </Field>
          </div>
        ) : (
          <Field label={t('merchant.coupons.amount')} error={errors.amount} required>
            <div className="w-40">
              <Input
                inputMode="decimal"
                value={form.amount}
                onChange={(e) => set('amount', e.target.value)}
                trailing={<span className="text-body">kr.</span>}
              />
            </div>
          </Field>
        )}

        <p className="tnum rounded-md bg-brand-50 px-4 py-3 text-body text-ink-900" aria-live="polite">
          {t('merchant.coupons.example', {
            subtotal: formatMoney(EXAMPLE_SUBTOTAL, locale),
            discount: formatMoney(exampleDiscount, locale),
            total: formatMoney(EXAMPLE_SUBTOTAL - exampleDiscount, locale),
          })}
        </p>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-body font-semibold text-ink-900">{t('merchant.coupons.validity')}</legend>
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t('merchant.coupons.from')} className="w-44">
              <Input type="date" value={form.fromDay} onChange={(e) => set('fromDay', e.target.value)} />
            </Field>
            <TimeSelect aria-label={t('merchant.coupons.fromTime')} value={form.fromTime} onChange={(v) => set('fromTime', v)} disabled={!form.fromDay} />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t('merchant.coupons.until')} className="w-44" error={errors.until}>
              <Input type="date" value={form.untilDay} onChange={(e) => set('untilDay', e.target.value)} />
            </Field>
            <TimeSelect aria-label={t('merchant.coupons.untilTime')} value={form.untilTime} onChange={(v) => set('untilTime', v)} disabled={!form.untilDay} />
          </div>
          <p className="text-caption text-ink-600">{t('merchant.coupons.validityHint')}</p>
        </fieldset>

        <Field label={t('merchant.coupons.minSubtotal')} hint={t('merchant.coupons.minSubtotalHint')} error={errors.minSubtotal}>
          <div className="w-40">
            <Input
              inputMode="decimal"
              value={form.minSubtotal}
              onChange={(e) => set('minSubtotal', e.target.value)}
              trailing={<span className="text-body">kr.</span>}
            />
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('merchant.coupons.usageLimit')} hint={t('merchant.coupons.unlimitedHint')} error={errors.usageLimit}>
            <Input inputMode="numeric" value={form.usageLimit} onChange={(e) => set('usageLimit', e.target.value)} />
          </Field>
          <Field label={t('merchant.coupons.perCustomer')} hint={t('merchant.coupons.unlimitedHint')} error={errors.perCustomer}>
            <Input inputMode="numeric" value={form.perCustomer} onChange={(e) => set('perCustomer', e.target.value)} />
          </Field>
        </div>
        <Checkbox label={t('merchant.coupons.firstOrder')} checked={form.firstOrderOnly} onCheckedChange={(on) => set('firstOrderOnly', on === true)} />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-body font-semibold text-ink-900">{t('merchant.coupons.appliesTo')}</legend>
          <div className="flex flex-wrap gap-2">
            {(['any', 'delivery', 'pickup'] as const).map((f) => (
              <label
                key={f}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border-subtle px-3 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50"
              >
                <input
                  type="radio"
                  name="coupon-fulfilment"
                  checked={form.fulfilment === f}
                  onChange={() => set('fulfilment', f)}
                  className="size-4 accent-brand-700"
                />
                <span className="text-body text-ink-900">{t(`merchant.coupons.fulfilment.${f}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {!coupon ? <Switch label={t('merchant.coupons.activeNow')} checked={form.active} onCheckedChange={(on) => set('active', on)} /> : null}
        {coupon ? <p className="text-caption text-ink-600">{t('merchant.coupons.createdAt', { date: formatDateTime(coupon.createdAt, locale) })}</p> : null}
        <button type="submit" hidden />
      </form>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent
          size="sm"
          title={t('merchant.coupons.deleteTitle', { code: coupon?.code ?? '' })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy} onClick={() => void remove()}>
                {t('merchant.coupons.delete')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.coupons.deleteBody')}</p>
        </DialogContent>
      </Dialog>
    </SheetContent>
  );
}
