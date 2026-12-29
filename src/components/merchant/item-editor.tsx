'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ImagePlus, Plus, Trash2, X } from 'lucide-react';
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
import { useMerchant } from '@/components/shell/merchant-area';
import { api, type Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { ApiImage } from '@/lib/customer/api-image';
import { nameOf } from '@/lib/customer/localized';
import { usePlatformStatus } from '@/lib/customer/platform';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { uploadErrorCode, uploadImage } from '@/lib/merchant/media';
import { itemState, menuKey, useMerchantMenu, type MenuItem, type MerchantMenu } from '@/lib/merchant/menu';
import { kroner, parseKroner } from '@/lib/merchant/money';
import { translateDynamic, type MessageKey } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';

export const ALLERGENS = [
  'gluten',
  'crustaceans',
  'eggs',
  'fish',
  'peanuts',
  'soybeans',
  'milk',
  'nuts',
  'celery',
  'mustard',
  'sesame',
  'sulphites',
  'lupin',
  'molluscs',
] as const;
type Allergen = (typeof ALLERGENS)[number];
type Level = 'contains' | 'may_contain' | 'none';
const DIETS = ['vegetarian', 'vegan', 'gluten_free', 'lactose_free', 'halal', 'spicy_1', 'spicy_2', 'spicy_3'] as const;
type Diet = (typeof DIETS)[number];
const MAX_PRICE_ORE = 500_000;

type VariantRow = { key: string; id?: string; nameDa: string; nameEn: string; price: string; isDefault: boolean };
type FormState = {
  categoryId: string;
  sku: string;
  nameDa: string;
  nameEn: string;
  descriptionDa: string;
  descriptionEn: string;
  priceMode: 'single' | 'variants';
  price: string;
  variants: VariantRow[];
  vatRateBp: number;
  groupIds: string[];
  allergens: Record<Allergen, Level>;
  confirmedNone: boolean;
  dietaryFlags: Diet[];
  deliveryAllowed: boolean;
  pickupAllowed: boolean;
  minAge: '' | '16' | '18';
  imageMediaId: string | null;
  image: Schemas['Image'] | null;
};

let keySeq = 0;
const newKey = () => `v${++keySeq}`;

function initialState(item: MenuItem | null, categoryId: string): FormState {
  const allergens = Object.fromEntries(ALLERGENS.map((a) => [a, 'none'])) as Record<Allergen, Level>;
  for (const a of item?.allergens ?? []) allergens[a.code as Allergen] = a.level;
  return {
    categoryId: item?.categoryId ?? categoryId,
    sku: item?.sku ?? '',
    nameDa: item?.nameDa ?? '',
    nameEn: item?.nameEn ?? '',
    descriptionDa: item?.descriptionDa ?? '',
    descriptionEn: item?.descriptionEn ?? '',
    priceMode: item && item.variants.length > 0 ? 'variants' : 'single',
    price: item ? kroner(item.basePriceOre) : '',
    variants: (item?.variants ?? []).map((v) => ({
      key: v.id,
      id: v.id,
      nameDa: v.nameDa,
      nameEn: v.nameEn ?? '',
      price: kroner(v.priceOre),
      isDefault: v.isDefault,
    })),
    vatRateBp: item?.vatRateBp ?? 2500,
    groupIds: item?.modifierGroupIds ?? [],
    allergens,
    confirmedNone: !!item?.allergensDeclared && item.allergens.length === 0,
    dietaryFlags: (item?.dietaryFlags ?? []) as Diet[],
    deliveryAllowed: item?.deliveryAllowed ?? true,
    pickupAllowed: item?.pickupAllowed ?? true,
    minAge: item?.minAge ? (String(item.minAge) as '16' | '18') : '',
    imageMediaId: null,
    image: (item?.image as Schemas['Image'] | null) ?? null,
  };
}

const ERRORS: Partial<Record<string, MessageKey>> = {
  ALLERGENS_NOT_DECLARED: 'merchant.item.errors.ALLERGENS_NOT_DECLARED',
  VARIANT_DEFAULT_REQUIRED: 'merchant.item.errors.VARIANT_DEFAULT_REQUIRED',
  SKU_TAKEN: 'merchant.item.errors.SKU_TAKEN',
  MEDIA_NOT_READY: 'merchant.item.errors.MEDIA_NOT_READY',
  LIMIT_REACHED: 'merchant.item.errors.LIMIT_REACHED',
  CATEGORY_NOT_FOUND: 'merchant.item.errors.CATEGORY_NOT_FOUND',
  MODIFIER_GROUP_NOT_FOUND: 'merchant.item.errors.MODIFIER_GROUP_NOT_FOUND',
};

/** M08 — create or edit one menu item: basics, price and variants, options, allergens, photo. */
export function ItemEditor() {
  const t = useT();
  const { rid } = useMerchant();
  const { itemId } = useParams<{ itemId: string }>();
  const menu = useMerchantMenu(rid);
  if (menu.isPending) return <Skeleton className="h-[32rem] rounded-lg" />;
  if (menu.isError) return <ErrorState error={menu.error} onRetry={() => menu.refetch()} variant="page" />;
  const isNew = itemId === 'new';
  const item = isNew ? null : (menu.data.categories.flatMap((c) => c.items).find((i) => i.id === itemId) ?? null);
  if (!isNew && !item) return <EmptyState title={t('merchant.item.notFound')} body={t('merchant.item.notFoundBody')} />;
  if (menu.data.categories.length === 0) return <EmptyState title={t('merchant.item.noCategories')} body={t('merchant.item.noCategoriesBody')} />;
  return <ItemForm key={item?.id ?? 'new'} menu={menu.data} item={item} />;
}

function Section({ id, title, children, description }: { id: string; title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="flex scroll-mt-24 flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1"
    >
      <div>
        <h2 id={`${id}-title`} className="text-h3 font-bold text-ink-900">
          {title}
        </h2>
        {description ? <p className="text-caption text-ink-600">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function ItemForm({ menu, item }: { menu: MerchantMenu; item: MenuItem | null }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { rid } = useMerchant();
  const platform = usePlatformStatus();
  const initial = useMemo(() => initialState(item, menu.categories[0]!.id), [item, menu.categories]);
  const [form, setForm] = useState<FormState>(initial);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<'uploading' | 'processing' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addGroup, setAddGroup] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const back = href(`/merchant/${rid}/menu`);
  const setVariants = (update: (rows: VariantRow[]) => VariantRow[]) => setForm((f) => ({ ...f, variants: update(f.variants) }));
  const patchVariant = (i: number, patch: Partial<VariantRow>) => setVariants((rows) => rows.map((v, j) => (j === i ? { ...v, ...patch } : v)));

  // Dirty-form guard when leaving the page.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const declared = form.confirmedNone || ALLERGENS.some((a) => form.allergens[a] !== 'none');
  const allergenItems = ALLERGENS.filter((a) => form.allergens[a] !== 'none').map((code) => ({
    code,
    level: form.allergens[code] as 'contains' | 'may_contain',
  }));

  function validate(): { ok: true; basePriceOre: number; variants: { row: VariantRow; priceOre: number }[] } | { ok: false } {
    const errs: Record<string, string> = {};
    if (!form.nameDa.trim()) errs.nameDa = t('merchant.menu.nameRequired');
    let basePriceOre = 0;
    const variants: { row: VariantRow; priceOre: number }[] = [];
    if (form.priceMode === 'single') {
      const ore = parseKroner(form.price);
      if (ore === null || ore > MAX_PRICE_ORE) errs.price = t('merchant.item.priceInvalid');
      else basePriceOre = ore;
    } else {
      if (form.variants.length < 2) errs.variants = t('merchant.item.twoVariants');
      for (const row of form.variants) {
        const ore = parseKroner(row.price);
        if (!row.nameDa.trim() || ore === null || ore > MAX_PRICE_ORE) errs.variants = t('merchant.item.variantInvalid');
        else variants.push({ row, priceOre: ore });
      }
      if (form.variants.filter((v) => v.isDefault).length !== 1) errs.variants = t('merchant.item.errors.VARIANT_DEFAULT_REQUIRED');
      basePriceOre = variants.length ? Math.min(...variants.map((v) => v.priceOre)) : 0;
    }
    if (form.allergens && form.confirmedNone && allergenItems.length) errs.allergens = t('merchant.item.noneConflict');
    setFieldErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) {
      const section = first === 'nameDa' ? 'basics' : first === 'allergens' ? 'allergens' : 'price';
      document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return { ok: false };
    }
    return { ok: true, basePriceOre, variants };
  }

  async function save() {
    const v = validate();
    if (!v.ok) return;
    setBusy(true);
    setError(null);
    const base = {
      categoryId: form.categoryId,
      sku: form.sku.trim() || null,
      nameDa: form.nameDa.trim(),
      nameEn: form.nameEn.trim() || null,
      descriptionDa: form.descriptionDa.trim() || null,
      descriptionEn: form.descriptionEn.trim() || null,
      basePriceOre: v.basePriceOre,
      vatRateBp: form.vatRateBp,
      dietaryFlags: form.dietaryFlags,
      deliveryAllowed: form.deliveryAllowed,
      pickupAllowed: form.pickupAllowed,
      minAge: form.minAge ? (Number(form.minAge) as 16 | 18) : null,
    };
    const P = { restaurantId: rid };
    try {
      if (!item) {
        const { data } = await api.POST('/api/v1/merchant/restaurants/{restaurantId}/menu/items', {
          params: { path: P },
          body: {
            ...base,
            ...(form.imageMediaId ? { imageMediaId: form.imageMediaId } : {}),
            ...(form.priceMode === 'variants'
              ? {
                  variants: v.variants.map(({ row, priceOre }) => ({
                    nameDa: row.nameDa.trim(),
                    nameEn: row.nameEn.trim() || null,
                    priceOre,
                    isDefault: row.isDefault,
                  })),
                }
              : {}),
            modifierGroupIds: form.groupIds,
            ...(declared ? { allergens: { items: allergenItems, confirmedNone: form.confirmedNone } } : {}),
          },
        });
        await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
        toast.success({ title: t('merchant.item.created') });
        // The route stays mounted in the background: leave a clean form behind for the next item.
        setForm(initial);
        const id = (data as { id?: string } | undefined)?.id;
        router.replace(href(id ? `/merchant/${rid}/menu/items/${id}` : `/merchant/${rid}/menu`));
        return;
      }

      const I = { ...P, itemId: item.id };
      await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/menu/items/{itemId}', {
        params: { path: I },
        body: { ...base, ...(form.imageMediaId || (item.image && !form.image) ? { imageMediaId: form.imageMediaId } : {}) },
      });
      // Variants: add, change, then remove (the default moves before its old row goes).
      const wanted = form.priceMode === 'variants' ? v.variants : [];
      const before = new Map(item.variants.map((x) => [x.id, x]));
      for (const { row, priceOre } of wanted) {
        const body = { nameDa: row.nameDa.trim(), nameEn: row.nameEn.trim() || null, priceOre, isDefault: row.isDefault };
        const old = row.id ? before.get(row.id) : undefined;
        if (!old) await api.POST('/api/v1/merchant/restaurants/{restaurantId}/menu/items/{itemId}/variants', { params: { path: I }, body });
        else if (old.nameDa !== body.nameDa || (old.nameEn ?? null) !== body.nameEn || old.priceOre !== priceOre || old.isDefault !== row.isDefault)
          await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/menu/items/{itemId}/variants/{variantId}', {
            params: { path: { ...I, variantId: old.id } },
            body,
          });
      }
      const keep = new Set(wanted.map((w) => w.row.id).filter(Boolean));
      const removed = item.variants.filter((x) => !keep.has(x.id)).sort((a, b) => Number(a.isDefault) - Number(b.isDefault));
      for (const x of removed)
        await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/menu/items/{itemId}/variants/{variantId}', {
          params: { path: { ...I, variantId: x.id } },
        });
      if (JSON.stringify(form.groupIds) !== JSON.stringify(item.modifierGroupIds))
        await api.PUT('/api/v1/merchant/restaurants/{restaurantId}/menu/items/{itemId}/modifier-groups', {
          params: { path: I },
          body: { groupIds: form.groupIds },
        });
      if (declared && (JSON.stringify(form.allergens) !== JSON.stringify(initial.allergens) || form.confirmedNone !== initial.confirmedNone))
        await api.PUT('/api/v1/merchant/restaurants/{restaurantId}/menu/items/{itemId}/allergens', {
          params: { path: I },
          body: { items: allergenItems, confirmedNone: form.confirmedNone },
        });
      await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
      // Start again from what the server now holds (new variant ids, attached image).
      const fresh = queryClient
        .getQueryData<MerchantMenu>(menuKey(rid))
        ?.categories.flatMap((c) => c.items)
        .find((i) => i.id === item.id);
      if (fresh) setForm(initialState(fresh, fresh.categoryId));
      toast.success({ title: t('merchant.item.saved') });
    } catch (err) {
      const code = isApiError(err) ? err.code : '';
      setError(merchantErrorMessage(t, err, ERRORS));
      if (code === 'ALLERGENS_NOT_DECLARED') document.getElementById('allergens')?.scrollIntoView({ behavior: 'smooth' });
      else window.scrollTo({ top: 0, behavior: 'smooth' });
      await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!item) return;
    setBusy(true);
    try {
      await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/menu/items/{itemId}', { params: { path: { restaurantId: rid, itemId: item.id } } });
      await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
      toast.success({ title: t('merchant.item.deleted', { name: item.nameDa }) });
      router.replace(back);
    } catch (err) {
      setConfirmDelete(false);
      setError(merchantErrorMessage(t, err, ERRORS));
      setBusy(false);
    }
  }

  async function pickImage(file: File | undefined) {
    if (!file) return;
    try {
      const media = await uploadImage(rid, 'menu_item', file, setUpload);
      setForm((f) => ({ ...f, imageMediaId: media.id, image: media.variants }));
    } catch (err) {
      toast.error({ title: translateDynamic(t, `merchant.upload.${uploadErrorCode(err)}`, t('merchant.upload.UPLOAD_FAILED')) });
    } finally {
      setUpload(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const status = item ? itemState({ ...item, allergensDeclared: item.allergensDeclared }) : 'draft';
  const groups = form.groupIds.map((id) => menu.modifierGroups.find((g) => g.id === id)).filter((g): g is MerchantMenu['modifierGroups'][number] => !!g);
  const free = menu.modifierGroups.filter((g) => !form.groupIds.includes(g.id));
  const moveGroup = (i: number, step: -1 | 1) => {
    setForm((f) => {
      const ids = [...f.groupIds];
      const j = i + step;
      if (j < 0 || j >= ids.length) return f;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      return { ...f, groupIds: ids };
    });
  };
  const previewPrice = form.priceMode === 'single' ? parseKroner(form.price) : Math.min(...form.variants.map((r) => parseKroner(r.price) ?? Infinity));

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PageHeader
        className="mb-0"
        title={
          <span className="flex flex-wrap items-center gap-3">
            {item ? nameOf(locale, item) : t('merchant.item.newTitle')}
            <StatusChip domain="menuItem" value={status} />
          </span>
        }
        breadcrumb={[{ label: t('nav.menu'), href: back }, { label: item ? nameOf(locale, item) : t('merchant.item.newTitle') }]}
        backHref={back}
        backLabel={t('nav.menu')}
      />
      <FormError message={error} />
      {item && item.allergensDeclared ? <Alert tone="info">{t('merchant.item.snapshotNote')}</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          noValidate
        >
          <Section id="basics" title={t('merchant.item.basics')}>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={t('merchant.menu.nameDa')} required error={fieldErrors.nameDa}>
                <Input value={form.nameDa} maxLength={120} onChange={(e) => set('nameDa', e.target.value)} />
              </Field>
              <Field label={t('merchant.menu.nameEn')} optionalText={t('common.optional')}>
                <Input value={form.nameEn} maxLength={120} onChange={(e) => set('nameEn', e.target.value)} />
              </Field>
              <Field label={t('merchant.item.descriptionDa')} optionalText={t('common.optional')}>
                <Textarea rows={3} maxLength={500} value={form.descriptionDa} onChange={(e) => set('descriptionDa', e.target.value)} />
              </Field>
              <Field label={t('merchant.item.descriptionEn')} optionalText={t('common.optional')}>
                <Textarea rows={3} maxLength={500} value={form.descriptionEn} onChange={(e) => set('descriptionEn', e.target.value)} />
              </Field>
              <Field label={t('merchant.item.category')} required>
                <NativeSelect value={form.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
                  {menu.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {nameOf(locale, c)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label={t('merchant.item.sku')} optionalText={t('common.optional')} hint={t('merchant.item.skuHint')}>
                <Input value={form.sku} maxLength={40} onChange={(e) => set('sku', e.target.value)} />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex size-28 items-center justify-center overflow-hidden rounded-md bg-surface-sunken">
                {form.image ? (
                  <ApiImage image={form.image} size="thumb" alt="" className="size-full object-cover" />
                ) : (
                  <ImagePlus aria-hidden className="size-8 text-ink-500" />
                )}
              </div>
              <div className="flex flex-col gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                  className="sr-only"
                  id="item-image"
                  tabIndex={-1}
                  aria-label={t('merchant.item.addImage')}
                  onChange={(e) => pickImage(e.target.files?.[0])}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" loading={upload !== null} onClick={() => fileRef.current?.click()}>
                    {form.image ? t('merchant.item.changeImage') : t('merchant.item.addImage')}
                  </Button>
                  {form.image && upload === null ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="text-danger-ink"
                      onClick={() => setForm((f) => ({ ...f, imageMediaId: null, image: null }))}
                    >
                      <Trash2 aria-hidden />
                      {t('merchant.profile.removeImage')}
                    </Button>
                  ) : null}
                </div>
                <p className="text-caption text-ink-600" aria-live="polite">
                  {upload ? t(`merchant.upload.stage.${upload}`) : t('merchant.item.imageHint')}
                </p>
              </div>
            </div>
          </Section>

          <Section id="price" title={t('merchant.item.price')} description={t('merchant.item.priceNote')}>
            <div role="radiogroup" aria-label={t('merchant.item.price')} className="flex flex-wrap gap-2">
              {(['single', 'variants'] as const).map((m) => (
                <Button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={form.priceMode === m}
                  variant={form.priceMode === m ? 'dark' : 'outline'}
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      priceMode: m,
                      variants:
                        m === 'variants' && f.variants.length === 0
                          ? [
                              { key: newKey(), nameDa: t('merchant.item.defaultVariantName'), nameEn: '', price: f.price, isDefault: true },
                              { key: newKey(), nameDa: '', nameEn: '', price: '', isDefault: false },
                            ]
                          : f.variants,
                    }))
                  }
                >
                  {t(`merchant.item.priceMode.${m}`)}
                </Button>
              ))}
            </div>
            {form.priceMode === 'single' ? (
              <Field label={t('merchant.item.priceKr')} required error={fieldErrors.price} className="max-w-48">
                <Input inputMode="decimal" value={form.price} placeholder="89,00" onChange={(e) => set('price', e.target.value)} />
              </Field>
            ) : (
              <fieldset className="flex flex-col gap-2">
                <legend className="sr-only">{t('merchant.item.variants')}</legend>
                {fieldErrors.variants ? <p className="text-caption font-semibold text-danger-ink">{fieldErrors.variants}</p> : null}
                <div
                  aria-hidden
                  className="grid grid-cols-[2.5rem_minmax(0,1fr)_6.5rem_2.5rem] md:grid-cols-[4.5rem_1fr_1fr_8rem_2.5rem] gap-2 text-caption font-semibold text-ink-600"
                >
                  <span className="text-center max-md:invisible">{t('merchant.item.default')}</span>
                  <span>{t('merchant.item.variantNameDa')}</span>
                  <span className="max-md:hidden">{t('merchant.item.variantNameEn')}</span>
                  <span>{t('merchant.item.priceKr')}</span>
                </div>
                {form.variants.map((row, i) => (
                  <div
                    key={row.key}
                    className="grid grid-cols-[2.5rem_minmax(0,1fr)_6.5rem_2.5rem] md:grid-cols-[4.5rem_1fr_1fr_8rem_2.5rem] items-center gap-2 max-md:border-b max-md:border-border-subtle max-md:pb-3"
                  >
                    <label className="flex h-10 items-center justify-center">
                      <input
                        type="radio"
                        name="default-variant"
                        className="size-4 accent-brand-700"
                        checked={row.isDefault}
                        onChange={() => setVariants((rows) => rows.map((v, j) => ({ ...v, isDefault: j === i })))}
                      />
                      <span className="sr-only">{t('merchant.item.makeDefault', { name: row.nameDa || String(i + 1) })}</span>
                    </label>
                    <Input
                      value={row.nameDa}
                      maxLength={60}
                      aria-label={t('merchant.item.variantNameDa')}
                      onChange={(e) => patchVariant(i, { nameDa: e.target.value })}
                    />
                    <Input
                      value={row.nameEn}
                      maxLength={60}
                      aria-label={t('merchant.item.variantNameEn')}
                      placeholder={t('merchant.item.variantNameEn')}
                      className="max-md:col-span-2 max-md:col-start-2 max-md:row-start-2 md:placeholder:text-transparent"
                      onChange={(e) => patchVariant(i, { nameEn: e.target.value })}
                    />
                    <Input
                      inputMode="decimal"
                      value={row.price}
                      aria-label={t('merchant.item.priceKr')}
                      onChange={(e) => patchVariant(i, { price: e.target.value })}
                    />
                    <IconButton
                      type="button"
                      label={t('merchant.item.removeVariant', { name: row.nameDa || String(i + 1) })}
                      disabled={form.variants.length <= 1}
                      onClick={() => {
                        setVariants((rows) => {
                          const rest = rows.filter((_, j) => j !== i);
                          if (row.isDefault && rest[0]) rest[0] = { ...rest[0], isDefault: true };
                          return rest;
                        });
                      }}
                    >
                      <Trash2 aria-hidden />
                    </IconButton>
                  </div>
                ))}
                <p className="text-caption text-ink-600">{t('merchant.item.defaultHint')}</p>
                <Button
                  type="button"
                  variant="link"
                  className="self-start"
                  onClick={() => setVariants((rows) => [...rows, { key: newKey(), nameDa: '', nameEn: '', price: '', isDefault: rows.length === 0 }])}
                >
                  <Plus aria-hidden />
                  {t('merchant.item.addVariant')}
                </Button>
              </fieldset>
            )}
            <Field label={t('merchant.item.vat')} className="max-w-48">
              <NativeSelect value={form.vatRateBp} onChange={(e) => set('vatRateBp', Number(e.target.value))}>
                <option value={2500}>25 %</option>
                <option value={0}>{t('merchant.item.vatFree')}</option>
              </NativeSelect>
            </Field>
          </Section>

          <Section id="options" title={t('merchant.item.options')} description={t('merchant.item.optionsNote')}>
            {groups.length === 0 ? <p className="text-body text-ink-600">{t('merchant.item.noOptions')}</p> : null}
            <ul className="flex flex-col gap-2">
              {groups.map((g, i) => (
                <li key={g.id} className="flex items-center gap-2 rounded-md border border-border-subtle px-3 py-2">
                  <span className="flex-1">
                    <span className="block font-semibold text-ink-900">{nameOf(locale, g)}</span>
                    <span className="block text-caption text-ink-600">
                      {g.required
                        ? t('merchant.menu.groupRequired', { min: g.minSelect, max: g.maxSelect })
                        : t('merchant.menu.groupOptional', { max: g.maxSelect })}{' '}
                      · {g.options.map((o) => nameOf(locale, o)).join(', ')}
                    </span>
                  </span>
                  <IconButton
                    type="button"
                    size="sm"
                    label={t('merchant.menu.moveUp', { name: nameOf(locale, g) })}
                    disabled={i === 0}
                    onClick={() => moveGroup(i, -1)}
                  >
                    <ArrowUp aria-hidden />
                  </IconButton>
                  <IconButton
                    type="button"
                    size="sm"
                    label={t('merchant.menu.moveDown', { name: nameOf(locale, g) })}
                    disabled={i === groups.length - 1}
                    onClick={() => moveGroup(i, 1)}
                  >
                    <ArrowDown aria-hidden />
                  </IconButton>
                  <IconButton
                    type="button"
                    size="sm"
                    label={t('merchant.item.unlinkGroup', { name: nameOf(locale, g) })}
                    onClick={() => setForm((f) => ({ ...f, groupIds: f.groupIds.filter((x) => x !== g.id) }))}
                  >
                    <X aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ul>
            {free.length ? (
              <div className="flex flex-wrap items-end gap-2">
                <Field label={t('merchant.item.linkGroup')} className="min-w-60">
                  <NativeSelect value={addGroup} onChange={(e) => setAddGroup(e.target.value)}>
                    <option value="">{t('merchant.item.chooseGroup')}</option>
                    {free.map((g) => (
                      <option key={g.id} value={g.id}>
                        {nameOf(locale, g)}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!addGroup}
                  onClick={() => {
                    setForm((f) => ({ ...f, groupIds: [...f.groupIds, addGroup] }));
                    setAddGroup('');
                  }}
                >
                  {t('merchant.item.link')}
                </Button>
              </div>
            ) : null}
            <Link
              href={href(`/merchant/${rid}/menu/modifiers`)}
              className="self-start text-caption font-semibold text-brand-700 underline-offset-2 hover:underline"
            >
              {t('merchant.groups.manage')}
            </Link>
          </Section>

          <Section id="allergens" title={t('merchant.item.allergens')} description={t('merchant.item.allergensNote')}>
            {!declared ? <Alert tone="warning">{t('merchant.item.notDeclared')}</Alert> : null}
            {fieldErrors.allergens ? <p className="text-caption font-semibold text-danger-ink">{fieldErrors.allergens}</p> : null}
            <div className="overflow-x-auto">
              <table className="w-full text-body">
                <thead className="text-caption text-ink-600">
                  <tr>
                    <th scope="col" className="py-2 text-left font-semibold">
                      {t('merchant.item.allergen')}
                    </th>
                    {(['contains', 'may_contain', 'none'] as const).map((l) => (
                      <th key={l} scope="col" className="px-2 py-2 text-center font-semibold">
                        {t(`merchant.item.level.${l}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {ALLERGENS.map((a) => (
                    <tr key={a}>
                      <th scope="row" className="py-2 text-left font-normal text-ink-900">
                        {t(`kitchen.allergens.${a}`)}
                      </th>
                      {(['contains', 'may_contain', 'none'] as const).map((l) => (
                        <td key={l} className="px-2 py-2 text-center">
                          <input
                            type="radio"
                            name={`allergen-${a}`}
                            value={l}
                            aria-label={`${t(`kitchen.allergens.${a}`)}: ${t(`merchant.item.level.${l}`)}`}
                            className="size-5 accent-brand-700"
                            checked={form.allergens[a] === l}
                            onChange={() =>
                              setForm((f) => ({ ...f, allergens: { ...f.allergens, [a]: l }, confirmedNone: l === 'none' ? f.confirmedNone : false }))
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Checkbox
              label={t('merchant.item.confirmNone')}
              description={t('merchant.item.confirmNoneBody')}
              checked={form.confirmedNone}
              disabled={allergenItems.length > 0}
              onCheckedChange={(v) => set('confirmedNone', v === true)}
            />
            <fieldset>
              <legend className="mb-2 text-body font-semibold text-ink-900">{t('merchant.item.diet')}</legend>
              <div className="flex flex-wrap gap-2">
                {DIETS.map((d) => {
                  const on = form.dietaryFlags.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setForm((f) => ({ ...f, dietaryFlags: f.dietaryFlags.includes(d) ? f.dietaryFlags.filter((x) => x !== d) : [...f.dietaryFlags, d] }))
                      }
                      className={cn(
                        'h-9 rounded-full border px-3 text-caption font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
                        on ? 'border-transparent bg-ink-800 text-white' : 'border-border-strong text-ink-800 hover:bg-surface-sunken',
                      )}
                    >
                      {t(`merchant.diet.${d}`)}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </Section>

          <Section id="availability" title={t('merchant.item.availability')}>
            <Switch label={t('merchant.fulfilment.delivery')} checked={form.deliveryAllowed} onCheckedChange={(v) => set('deliveryAllowed', v)} />
            <Switch label={t('merchant.fulfilment.pickup')} checked={form.pickupAllowed} onCheckedChange={(v) => set('pickupAllowed', v)} />
            <Field label={t('merchant.item.age')} hint={t('merchant.item.ageHint')} className="max-w-md">
              <NativeSelect value={form.minAge} onChange={(e) => set('minAge', e.target.value as FormState['minAge'])}>
                <option value="">{t('merchant.item.ageNone')}</option>
                <option value="16">{t('merchant.item.ageFrom', { age: 16 })}</option>
                <option value="18">{t('merchant.item.ageFrom', { age: 18 })}</option>
              </NativeSelect>
            </Field>
            {form.minAge && platform.data && !platform.data.ageRestrictedOrdering ? <Alert tone="warning">{t('merchant.item.ageOff')}</Alert> : null}
            {item ? <p className="text-caption text-ink-600">{t('merchant.item.soldOutHint')}</p> : null}
          </Section>
        </form>

        <aside aria-label={t('merchant.item.preview')} className="hidden xl:block">
          <div className="sticky top-24 flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 shadow-e1">
            <p className="text-caption font-semibold text-ink-600 uppercase">{t('merchant.item.preview')}</p>
            {form.image ? <ApiImage image={form.image} size="card" alt="" className="aspect-[4/3] w-full rounded-md object-cover" /> : null}
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-h3 font-bold text-ink-900">{(locale === 'en' && form.nameEn) || form.nameDa || '—'}</span>
              <span className="tnum font-semibold text-ink-900">
                {previewPrice !== null && Number.isFinite(previewPrice)
                  ? form.priceMode === 'variants'
                    ? t('merchant.menu.from', { price: formatMoney(previewPrice, locale) })
                    : formatMoney(previewPrice, locale)
                  : ''}
              </span>
            </p>
            {(locale === 'en' && form.descriptionEn) || form.descriptionDa ? (
              <p className="text-body text-ink-800">{(locale === 'en' && form.descriptionEn) || form.descriptionDa}</p>
            ) : null}
            {form.priceMode === 'variants' ? (
              <p className="text-caption text-ink-600">
                {form.variants
                  .filter((v) => v.nameDa)
                  .map((v) => v.nameDa)
                  .join(' · ')}
              </p>
            ) : null}
            {groups.length ? <p className="text-caption text-ink-600">{groups.map((g) => nameOf(locale, g)).join(' · ')}</p> : null}
            <p className="text-caption text-ink-800">
              <span className="font-semibold">{t('merchant.item.allergens')}: </span>
              {allergenItems.length
                ? allergenItems
                    .map(
                      (a) => t(`kitchen.allergens.${a.code}`) + (a.level === 'may_contain' ? ` (${t('merchant.item.level.may_contain').toLowerCase()})` : ''),
                    )
                    .join(', ')
                : form.confirmedNone
                  ? t('merchant.menu.noAllergens')
                  : t('merchant.menu.missingAllergens')}
            </p>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center gap-2 border-t border-border-subtle bg-surface/95 px-4 py-3 shadow-e3 backdrop-blur md:left-20 xl:left-66">
        {item ? (
          <Button type="button" variant="ghost" className="text-danger-ink" onClick={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden />
            {t('merchant.item.delete')}
          </Button>
        ) : null}
        <span className="ml-auto text-caption text-ink-600">{dirty ? t('merchant.item.unsaved') : ''}</span>
        <Button asChild variant="outline">
          <Link href={back}>{t('common.cancel')}</Link>
        </Button>
        <Button loading={busy} disabled={(!dirty && !!item) || upload !== null} onClick={save}>
          {t('common.save')}
        </Button>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent
          size="sm"
          title={t('merchant.item.deleteTitle', { name: item?.nameDa ?? '' })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy} onClick={remove}>
                {t('merchant.item.delete')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.item.deleteBody')}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
