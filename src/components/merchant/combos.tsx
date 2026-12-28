'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Layers, Pencil, Plus, Trash2, TriangleAlert, X } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { ImageField, type ImageValue } from '@/components/media/image-field';
import { useMerchant } from '@/components/shell/merchant-area';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { ApiImage } from '@/lib/customer/api-image';
import { nameOf } from '@/lib/customer/localized';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import {
  COMBO_CHOICES_MAX,
  COMBO_SELECT_MAX,
  COMBO_SLOTS_MAX,
  comboProblems,
  combosKey,
  useCombos,
  type Combo,
  type ComboProblem,
} from '@/lib/merchant/combos';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { uploadImage } from '@/lib/merchant/media';
import { menuKey, useMerchantMenu, type MenuItem, type MerchantMenu } from '@/lib/merchant/menu';
import { kroner, parseKroner } from '@/lib/merchant/money';
import type { MessageKey, Translate } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';

const MAX_PRICE_ORE = 500_000;
const ERRORS: Partial<Record<string, MessageKey>> = {
  COMBO_INVALID: 'merchant.combos.errors.COMBO_INVALID',
  COMBO_LIMIT: 'merchant.combos.errors.COMBO_LIMIT',
  VERSION_CONFLICT: 'merchant.combos.errors.VERSION_CONFLICT',
  MEDIA_NOT_READY: 'merchant.item.errors.MEDIA_NOT_READY',
};

function problemText(t: Translate, p: ComboProblem): string {
  if (p.kind === 'noChoice') return t('merchant.combos.problem.noChoice', { slot: p.slot });
  return t(`merchant.combos.problem.${p.kind}`, { slot: p.slot, item: p.item });
}

function slotRule(t: Translate, min: number, max: number): string {
  return min === max ? t('merchant.combos.pickN', { n: min }) : t('merchant.combos.pickRange', { min, max });
}

/** M10 list — the restaurant's meal deals with price, parts, whether customers can order them, and a stock switch. */
export function ComboList() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const queryClient = useQueryClient();
  const combos = useCombos(rid);
  const menu = useMerchantMenu(rid);
  const back = href(`/merchant/${rid}/menu`);
  const canWrite = can('menu.write');

  async function setAvailable(combo: Combo, on: boolean) {
    queryClient.setQueryData<Combo[]>(combosKey(rid), (list) => list?.map((c) => (c.id === combo.id ? { ...c, isAvailable: on } : c)));
    try {
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/menu/combos/{comboId}/availability', {
        params: { path: { restaurantId: rid, comboId: combo.id } },
        body: { isAvailable: on },
      });
      toast.success({ title: t(on ? 'merchant.combos.nowAvailable' : 'merchant.combos.nowHidden', { name: combo.nameDa }) });
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err, ERRORS) });
    } finally {
      await queryClient.invalidateQueries({ queryKey: combosKey(rid) });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={t('merchant.combos.title')}
        description={t('merchant.combos.intro')}
        breadcrumb={[{ label: t('nav.menu'), href: back }, { label: t('merchant.combos.title') }]}
        backHref={back}
        backLabel={t('nav.menu')}
        actions={
          canWrite ? (
            <Button asChild>
              <Link href={href(`/merchant/${rid}/menu/combos/new`)}>
                <Plus aria-hidden />
                {t('merchant.combos.new')}
              </Link>
            </Button>
          ) : null
        }
      />
      {combos.isPending || menu.isPending ? (
        <Skeleton className="h-64 rounded-lg" />
      ) : combos.isError ? (
        <ErrorState error={combos.error} onRetry={() => combos.refetch()} variant="page" />
      ) : combos.data.length === 0 ? (
        <EmptyState
          icon={<Layers aria-hidden />}
          title={t('merchant.combos.emptyTitle')}
          body={t('merchant.combos.emptyBody')}
          action={
            canWrite ? (
              <Button asChild>
                <Link href={href(`/merchant/${rid}/menu/combos/new`)}>{t('merchant.combos.new')}</Link>
              </Button>
            ) : null
          }
        />
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {combos.data.map((combo) => {
            const problems = comboProblems(combo, menu.data);
            return (
              <li key={combo.id} className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {combo.image ? <ApiImage image={combo.image} size="thumb" alt="" className="size-14 shrink-0 rounded-md" /> : null}
                    <div className="min-w-0">
                      <h2 className="text-h3 font-bold text-ink-900">{nameOf(locale, combo)}</h2>
                      <p className="tnum text-body font-semibold text-ink-800">{formatMoney(combo.priceOre, locale)}</p>
                    </div>
                  </div>
                  <StatusChip domain="menuItem" value={!combo.isAvailable ? 'unavailable' : problems.length ? 'draft' : 'available'} />
                </div>
                <ul className="flex flex-col gap-1 text-caption text-ink-600">
                  {combo.slots.map((s) => (
                    <li key={s.id}>
                      <span className="font-semibold text-ink-800">{nameOf(locale, s)}</span> ({slotRule(t, s.minSelect, s.maxSelect)}):{' '}
                      {s.choices.map((c) => (c.item ? nameOf(locale, c.item) : '?') + (c.variant ? ` ${nameOf(locale, c.variant)}` : '')).join(', ')}
                    </li>
                  ))}
                </ul>
                {problems.length ? (
                  <p className="flex items-start gap-1.5 text-caption font-semibold text-warning-ink">
                    <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {problemText(t, problems[0]!)}
                    {problems.length > 1 ? ` ${t('merchant.combos.moreProblems', { count: problems.length - 1 })}` : ''}
                  </p>
                ) : null}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
                  {canWrite ? (
                    <Switch
                      label={combo.isAvailable ? t('merchant.combos.onMenu') : t('merchant.combos.offMenu')}
                      checked={combo.isAvailable}
                      onCheckedChange={(on) => void setAvailable(combo, on)}
                    />
                  ) : (
                    <span />
                  )}
                  {canWrite ? (
                    <Button asChild variant="outline" size="sm">
                      <Link href={href(`/merchant/${rid}/menu/combos/${combo.id}`)} aria-label={t('merchant.combos.editName', { name: combo.nameDa })}>
                        <Pencil aria-hidden />
                        {t('common.edit')}
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface ChoiceRow {
  key: string;
  itemId: string;
  variantId: string | null;
  supplement: string;
  /** From the server, for chips of items that no longer exist. */
  label?: string;
  deleted?: boolean;
}
interface SlotRow {
  key: string;
  nameDa: string;
  nameEn: string;
  min: number;
  max: number;
  allowRepeat: boolean;
  choices: ChoiceRow[];
}
interface ComboForm {
  nameDa: string;
  nameEn: string;
  descriptionDa: string;
  descriptionEn: string;
  price: string;
  categoryId: string;
  photo: ImageValue;
  slots: SlotRow[];
}

let keySeq = 0;
const newKey = () => `k${++keySeq}`;
const blankSlot = (nameDa = ''): SlotRow => ({ key: newKey(), nameDa, nameEn: '', min: 1, max: 1, allowRepeat: false, choices: [] });

function initialForm(combo: Combo | null, t: Translate): ComboForm {
  return {
    nameDa: combo?.nameDa ?? '',
    nameEn: combo?.nameEn ?? '',
    descriptionDa: combo?.descriptionDa ?? '',
    descriptionEn: combo?.descriptionEn ?? '',
    price: combo ? kroner(combo.priceOre) : '',
    categoryId: combo?.categoryId ?? '',
    photo: { mediaId: null, image: combo?.image ?? null },
    slots: combo
      ? combo.slots.map((s) => ({
          key: s.id,
          nameDa: s.nameDa,
          nameEn: s.nameEn ?? '',
          min: s.minSelect,
          max: s.maxSelect,
          allowRepeat: s.allowRepeat,
          choices: s.choices.map((c) => ({
            key: c.id,
            itemId: c.itemId,
            variantId: c.variantId,
            supplement: kroner(c.supplementOre),
            label: c.item?.nameDa,
            deleted: !c.item || c.item.deleted,
          })),
        }))
      : [blankSlot(t('merchant.combos.exampleSlot'))],
  };
}

/** Only what is saved: keys and labels never make the form dirty. */
const slotsKey = (slots: SlotRow[]) =>
  JSON.stringify(slots.map((s) => [s.nameDa, s.nameEn, s.min, s.max, s.allowRepeat, s.choices.map((c) => [c.itemId, c.variantId, c.supplement])]));
const comparable = (f: ComboForm) => JSON.stringify({ ...f, photo: [f.photo.mediaId, !!f.photo.image], slots: slotsKey(f.slots) });

/** M10 editor — `/menu/combos/new` creates, `/menu/combos/<id>` edits. */
export function ComboEditor() {
  const t = useT();
  const { rid } = useMerchant();
  const { comboId } = useParams<{ comboId: string }>();
  const combos = useCombos(rid);
  const menu = useMerchantMenu(rid);
  if (combos.isPending || menu.isPending) return <Skeleton className="h-[32rem] rounded-lg" />;
  if (combos.isError) return <ErrorState error={combos.error} onRetry={() => combos.refetch()} variant="page" />;
  if (menu.isError) return <ErrorState error={menu.error} onRetry={() => menu.refetch()} variant="page" />;
  const combo = comboId === 'new' ? null : (combos.data.find((c) => c.id === comboId) ?? null);
  if (comboId !== 'new' && !combo) return <EmptyState title={t('merchant.combos.notFound')} />;
  return <ComboForm key={combo ? `${combo.id}:${combo.version}` : 'new'} combo={combo} menu={menu.data} />;
}

function ComboForm({ combo, menu }: { combo: Combo | null; menu: MerchantMenu }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { rid, can } = useMerchant();
  const initial = useMemo(() => initialForm(combo, t), [combo, t]);
  const [form, setForm] = useState<ComboForm>(initial);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const back = href(`/merchant/${rid}/menu/combos`);
  const dirty = comparable(form) !== comparable(initial);
  const items = useMemo(() => new Map(menu.categories.flatMap((c) => c.items).map((i) => [i.id, i])), [menu.categories]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const patchSlot = (key: string, patch: Partial<SlotRow> | ((s: SlotRow) => Partial<SlotRow>)) =>
    setForm((f) => ({ ...f, slots: f.slots.map((s) => (s.key === key ? { ...s, ...(typeof patch === 'function' ? patch(s) : patch) } : s)) }));
  const patchChoice = (slotKey: string, choiceKey: string, patch: Partial<ChoiceRow>) =>
    patchSlot(slotKey, (s) => ({ choices: s.choices.map((c) => (c.key === choiceKey ? { ...c, ...patch } : c)) }));
  const moveSlot = (i: number, step: -1 | 1) =>
    setForm((f) => {
      const slots = [...f.slots];
      const j = i + step;
      if (j < 0 || j >= slots.length) return f;
      [slots[i], slots[j]] = [slots[j]!, slots[i]!];
      return { ...f, slots };
    });

  // Problems against the live menu, for the form as it is now.
  const problems = comboProblems(
    {
      slots: form.slots.map((s) => ({
        id: s.key,
        nameDa: s.nameDa || '…',
        nameEn: null,
        minSelect: s.min,
        maxSelect: s.max,
        allowRepeat: s.allowRepeat,
        choices: s.choices.map((c) => ({
          id: c.key,
          itemId: c.itemId,
          variantId: c.variantId,
          supplementOre: 0,
          item: { id: c.itemId, nameDa: c.label ?? items.get(c.itemId)?.nameDa ?? '?', nameEn: null, deleted: !!c.deleted, declared: true },
          variant: null,
        })),
      })),
    },
    menu,
  );

  // What the default picks would cost one by one (info only).
  const priceOre = parseKroner(form.price);
  const singlesOre = form.slots.reduce((sum, s) => {
    const first = s.choices.map((c) => items.get(c.itemId)).find(Boolean);
    if (!first) return sum;
    const variant = first.variants.find((v) => v.isDefault);
    return sum + (variant?.priceOre ?? first.priceOre ?? first.basePriceOre) * s.min;
  }, 0);

  function validate() {
    const errs: Record<string, string> = {};
    if (!form.nameDa.trim()) errs.nameDa = t('merchant.menu.nameRequired');
    if (priceOre === null || priceOre < 100 || priceOre > MAX_PRICE_ORE) errs.price = t('merchant.combos.priceInvalid');
    if (form.slots.length === 0) errs.slots = t('merchant.combos.needSlot');
    for (const s of form.slots) {
      if (!s.nameDa.trim()) errs[`slot-${s.key}`] = t('merchant.combos.slotNameRequired');
      else if (s.choices.length === 0) errs[`slot-${s.key}`] = t('merchant.combos.needChoice');
      else if (s.choices.some((c) => c.deleted)) errs[`slot-${s.key}`] = t('merchant.combos.removeDeleted');
      else if (s.choices.some((c) => parseKroner(c.supplement || '0') === null)) errs[`slot-${s.key}`] = t('merchant.combos.supplementInvalid');
      else if (s.max < s.min) errs[`slot-${s.key}`] = t('merchant.combos.ruleInvalid');
    }
    setFieldErrors(errs);
    const first = Object.keys(errs)[0];
    if (first)
      document
        .getElementById(first === 'nameDa' || first === 'price' ? 'combo-basics' : first === 'slots' ? 'combo-slots' : first)
        ?.scrollIntoView({ block: 'center' });
    return !first;
  }

  async function save() {
    if (!validate()) return;
    setBusy(true);
    setError(null);
    const slots = form.slots.map((s) => ({
      nameDa: s.nameDa.trim(),
      nameEn: s.nameEn.trim() || null,
      minSelect: s.min,
      maxSelect: s.max,
      allowRepeat: s.allowRepeat,
      choices: s.choices.map((c) => ({ itemId: c.itemId, variantId: c.variantId, supplementOre: parseKroner(c.supplement || '0')! })),
    }));
    const fields = {
      nameDa: form.nameDa.trim(),
      nameEn: form.nameEn.trim() || null,
      descriptionDa: form.descriptionDa.trim() || null,
      descriptionEn: form.descriptionEn.trim() || null,
      priceOre: priceOre!,
      categoryId: form.categoryId || null,
      // Only when the photo changed: a new upload, or null to remove it.
      ...(form.photo.mediaId || (initial.photo.image && !form.photo.image) ? { imageMediaId: form.photo.mediaId } : {}),
    };
    const P = { restaurantId: rid };
    try {
      if (!combo) {
        const { data } = await api.POST('/api/v1/merchant/restaurants/{restaurantId}/menu/combos', { params: { path: P }, body: { ...fields, slots } });
        await queryClient.invalidateQueries({ queryKey: combosKey(rid) });
        toast.success({ title: t('merchant.combos.created') });
        setForm(initial);
        const id = (data as { id?: string } | undefined)?.id;
        router.replace(id ? href(`/merchant/${rid}/menu/combos/${id}`) : back);
        return;
      }
      const slotsChanged = slotsKey(form.slots) !== slotsKey(initial.slots);
      await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/menu/combos/{comboId}', {
        params: { path: { ...P, comboId: combo.id } },
        body: { version: combo.version, ...fields, ...(slotsChanged ? { slots } : {}) },
      });
      // A new version re-keys the form, which then starts from the saved combo.
      await queryClient.invalidateQueries({ queryKey: combosKey(rid) });
      toast.success({ title: t('merchant.combos.saved') });
    } catch (err) {
      setError(merchantErrorMessage(t, err, ERRORS));
      if (isApiError(err) && err.code === 'VERSION_CONFLICT') await queryClient.invalidateQueries({ queryKey: combosKey(rid) });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!combo) return;
    setBusy(true);
    try {
      await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/menu/combos/{comboId}', { params: { path: { restaurantId: rid, comboId: combo.id } } });
      await queryClient.invalidateQueries({ queryKey: combosKey(rid) });
      await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
      toast.success({ title: t('merchant.combos.deleted', { name: combo.nameDa }) });
      router.replace(back);
    } catch (err) {
      setConfirmDelete(false);
      setError(merchantErrorMessage(t, err, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  const title = combo ? nameOf(locale, combo) : t('merchant.combos.new');
  return (
    <div className="flex flex-col gap-6 pb-24">
      <PageHeader
        className="mb-0"
        title={title}
        breadcrumb={[{ label: t('nav.menu'), href: href(`/merchant/${rid}/menu`) }, { label: t('merchant.combos.title'), href: back }, { label: title }]}
        backHref={back}
        backLabel={t('merchant.combos.title')}
      />
      <FormError message={error} />
      {problems.length ? (
        <Alert tone="warning" title={t('merchant.combos.notOrderable')}>
          <ul className="list-disc pl-5">
            {problems.map((p, i) => (
              <li key={i}>{problemText(t, p)}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <form
        className="flex flex-col gap-6"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section
          id="combo-basics"
          aria-labelledby="combo-basics-title"
          className="flex scroll-mt-24 flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1"
        >
          <h2 id="combo-basics-title" className="text-h3 font-bold text-ink-900">
            {t('merchant.item.basics')}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t('merchant.menu.nameDa')} required error={fieldErrors.nameDa}>
              <Input
                value={form.nameDa}
                maxLength={120}
                placeholder={t('merchant.combos.namePlaceholder')}
                onChange={(e) => setForm((f) => ({ ...f, nameDa: e.target.value }))}
              />
            </Field>
            <Field label={t('merchant.menu.nameEn')} optionalText={t('common.optional')}>
              <Input value={form.nameEn} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, nameEn: e.target.value }))} />
            </Field>
            <Field label={t('merchant.item.descriptionDa')} optionalText={t('common.optional')}>
              <Textarea value={form.descriptionDa} maxLength={1000} rows={2} onChange={(e) => setForm((f) => ({ ...f, descriptionDa: e.target.value }))} />
            </Field>
            <Field label={t('merchant.item.descriptionEn')} optionalText={t('common.optional')}>
              <Textarea value={form.descriptionEn} maxLength={1000} rows={2} onChange={(e) => setForm((f) => ({ ...f, descriptionEn: e.target.value }))} />
            </Field>
            <Field label={t('merchant.combos.price')} required error={fieldErrors.price} hint={t('merchant.combos.priceHint')}>
              <Input inputMode="decimal" value={form.price} placeholder="149,00" onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
            </Field>
            <Field label={t('merchant.combos.category')} hint={t('merchant.combos.categoryHint')}>
              <NativeSelect value={form.categoryId} onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}>
                <option value="">{t('merchant.combos.ownGroup')}</option>
                {menu.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {nameOf(locale, c)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <ImageField
            id="combo-image"
            label={t('merchant.combos.photo')}
            hint={t('merchant.combos.photoHint')}
            value={form.photo.image}
            shape="square"
            disabled={!can('media.upload')}
            upload={(file, onStage) => uploadImage(rid, 'combo', file, onStage)}
            onChange={(photo) => setForm((f) => ({ ...f, photo }))}
            onBusyChange={setUploading}
          />
          {priceOre !== null && singlesOre > 0 ? (
            <p className="text-caption text-ink-600">
              {singlesOre > priceOre
                ? t('merchant.combos.saving', { singles: formatMoney(singlesOre, locale), saving: formatMoney(singlesOre - priceOre, locale) })
                : t('merchant.combos.noSaving', { singles: formatMoney(singlesOre, locale) })}
            </p>
          ) : null}
        </section>

        <section id="combo-slots" aria-labelledby="combo-slots-title" className="flex scroll-mt-24 flex-col gap-4">
          <div>
            <h2 id="combo-slots-title" className="text-h3 font-bold text-ink-900">
              {t('merchant.combos.slots')}
            </h2>
            <p className="text-caption text-ink-600">{t('merchant.combos.slotsNote')}</p>
            {fieldErrors.slots ? <p className="text-caption font-semibold text-danger-ink">{fieldErrors.slots}</p> : null}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {form.slots.map((slot, i) => (
              <SlotCard
                key={slot.key}
                slot={slot}
                index={i}
                count={form.slots.length}
                menu={menu}
                error={fieldErrors[`slot-${slot.key}`]}
                onPatch={(patch) => patchSlot(slot.key, patch)}
                onPatchChoice={(choiceKey, patch) => patchChoice(slot.key, choiceKey, patch)}
                onMove={(step) => moveSlot(i, step)}
                onRemove={() => setForm((f) => ({ ...f, slots: f.slots.filter((s) => s.key !== slot.key) }))}
              />
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={form.slots.length >= COMBO_SLOTS_MAX}
            onClick={() => setForm((f) => ({ ...f, slots: [...f.slots, blankSlot()] }))}
          >
            <Plus aria-hidden />
            {t('merchant.combos.addSlot')}
          </Button>
        </section>
      </form>

      <div className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center gap-2 border-t border-border-subtle bg-surface/95 px-4 py-3 shadow-e3 backdrop-blur md:left-20 xl:left-66">
        {combo ? (
          <Button type="button" variant="ghost" className="text-danger-ink" onClick={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden />
            <span className="max-sm:sr-only">{t('merchant.combos.delete')}</span>
          </Button>
        ) : null}
        <span className="ml-auto text-caption text-ink-600">{dirty ? t('merchant.item.unsaved') : ''}</span>
        <Button asChild variant="outline">
          <Link href={back}>{t('common.cancel')}</Link>
        </Button>
        <Button loading={busy} disabled={(!dirty && !!combo) || uploading} onClick={save}>
          {t('common.save')}
        </Button>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent
          size="sm"
          title={t('merchant.combos.deleteTitle', { name: combo?.nameDa ?? '' })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy} onClick={remove}>
                {t('merchant.combos.delete')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.combos.deleteBody')}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SlotCard({
  slot,
  index,
  count,
  menu,
  error,
  onPatch,
  onPatchChoice,
  onMove,
  onRemove,
}: {
  slot: SlotRow;
  index: number;
  count: number;
  menu: MerchantMenu;
  error?: string;
  onPatch: (patch: Partial<SlotRow> | ((s: SlotRow) => Partial<SlotRow>)) => void;
  onPatchChoice: (choiceKey: string, patch: Partial<ChoiceRow>) => void;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const [pick, setPick] = useState('');
  const items = new Map(menu.categories.flatMap((c) => c.items).map((i) => [i.id, i] as const));
  const label = slot.nameDa.trim() || t('merchant.combos.slotN', { n: index + 1 });
  const taken = new Set(slot.choices.map((c) => `${c.itemId}:${c.variantId ?? ''}`));
  const legendId = `slot-${slot.key}-legend`;

  function add() {
    if (!pick) return;
    const [itemId, variantId] = pick.split(':') as [string, string | undefined];
    onPatch((s) => ({ choices: [...s.choices, { key: newKey(), itemId, variantId: variantId || null, supplement: '0,00' }] }));
    setPick('');
  }

  return (
    <fieldset
      id={`slot-${slot.key}`}
      aria-labelledby={legendId}
      className="flex scroll-mt-24 flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 id={legendId} className="text-body-lg font-bold text-ink-900">
          {t('merchant.combos.slotN', { n: index + 1 })} · {label} <span className="font-normal text-ink-600">({slotRule(t, slot.min, slot.max)})</span>
        </h3>
        <div className="flex shrink-0">
          <IconButton type="button" size="sm" label={t('merchant.menu.moveUp', { name: label })} disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp aria-hidden />
          </IconButton>
          <IconButton type="button" size="sm" label={t('merchant.menu.moveDown', { name: label })} disabled={index === count - 1} onClick={() => onMove(1)}>
            <ArrowDown aria-hidden />
          </IconButton>
          <IconButton type="button" size="sm" label={t('merchant.combos.removeSlot', { name: label })} disabled={count <= 1} onClick={onRemove}>
            <Trash2 aria-hidden />
          </IconButton>
        </div>
      </div>
      {error ? <p className="text-caption font-semibold text-danger-ink">{error}</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('merchant.combos.slotNameDa')} required>
          <Input value={slot.nameDa} maxLength={120} placeholder={t('merchant.combos.exampleSlot')} onChange={(e) => onPatch({ nameDa: e.target.value })} />
        </Field>
        <Field label={t('merchant.menu.nameEn')} optionalText={t('common.optional')}>
          <Input value={slot.nameEn} maxLength={120} onChange={(e) => onPatch({ nameEn: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('merchant.groups.min')} className="w-24">
          <NativeSelect
            value={String(slot.min)}
            onChange={(e) => onPatch((s) => ({ min: Number(e.target.value), max: Math.max(s.max, Number(e.target.value)) }))}
          >
            {Array.from({ length: COMBO_SELECT_MAX }, (_, i) => i + 1).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('merchant.groups.max')} className="w-24">
          <NativeSelect
            value={String(slot.max)}
            onChange={(e) => onPatch((s) => ({ max: Number(e.target.value), min: Math.min(s.min, Number(e.target.value)) }))}
          >
            {Array.from({ length: COMBO_SELECT_MAX }, (_, i) => i + 1).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </NativeSelect>
        </Field>
        {slot.max > 1 ? (
          <Checkbox label={t('merchant.combos.allowRepeat')} checked={slot.allowRepeat} onCheckedChange={(on) => onPatch({ allowRepeat: on === true })} />
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-caption font-semibold text-ink-600">{t('merchant.combos.choices')}</p>
        {slot.choices.length === 0 ? <p className="text-caption text-ink-600">{t('merchant.combos.noChoices')}</p> : null}
        <ul className="flex flex-col gap-2">
          {slot.choices.map((c) => {
            const item = items.get(c.itemId);
            const variant = item?.variants.find((v) => v.id === c.variantId);
            const name = item ? nameOf(locale, item) + (variant ? ` · ${nameOf(locale, variant)}` : '') : (c.label ?? '?');
            const gone = c.deleted || !item;
            return (
              <li
                key={c.key}
                className={cn('flex items-center gap-2 rounded-md border px-3 py-1.5', gone ? 'border-danger bg-danger-tint' : 'border-border-subtle')}
              >
                <span className="min-w-0 flex-1 truncate text-body text-ink-900">
                  {name}
                  {gone ? <span className="ml-2 text-caption font-semibold text-danger-ink">{t('merchant.combos.deletedItem')}</span> : null}
                  {item && !item.isAvailable ? <span className="ml-2 text-caption font-semibold text-warning-ink">{t('merchant.menu.soldOut')}</span> : null}
                </span>
                <span className="text-caption text-ink-600" aria-hidden>
                  +
                </span>
                <Input
                  inputMode="decimal"
                  className="w-24"
                  value={c.supplement}
                  aria-label={t('merchant.combos.supplementFor', { name })}
                  onChange={(e) => onPatchChoice(c.key, { supplement: e.target.value })}
                />
                <IconButton
                  type="button"
                  size="sm"
                  label={t('merchant.combos.removeChoice', { name })}
                  onClick={() => onPatch((s) => ({ choices: s.choices.filter((x) => x.key !== c.key) }))}
                >
                  <X aria-hidden />
                </IconButton>
              </li>
            );
          })}
        </ul>
        {slot.choices.length < COMBO_CHOICES_MAX ? (
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t('merchant.combos.addChoice')} className="min-w-0 flex-1">
              <NativeSelect value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">{t('merchant.combos.chooseItem')}</option>
                {menu.categories.map((cat) => (
                  <optgroup key={cat.id} label={nameOf(locale, cat)}>
                    {cat.items.flatMap((i: MenuItem) => {
                      const rows = [{ value: `${i.id}:`, label: nameOf(locale, i) + (i.variants.length ? ` (${t('merchant.combos.defaultSize')})` : '') }];
                      for (const v of i.variants) rows.push({ value: `${i.id}:${v.id}`, label: `${nameOf(locale, i)} · ${nameOf(locale, v)}` });
                      return rows
                        .filter((r) => !taken.has(r.value))
                        .map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ));
                    })}
                  </optgroup>
                ))}
              </NativeSelect>
            </Field>
            <Button type="button" variant="outline" disabled={!pick} onClick={add}>
              <Plus aria-hidden />
              {t('merchant.combos.add')}
            </Button>
          </div>
        ) : null}
        <p className="text-caption text-ink-600">{t('merchant.combos.supplementHint')}</p>
      </div>
    </fieldset>
  );
}
