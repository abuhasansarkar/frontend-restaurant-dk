'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Clock, ImageOff, Pencil, Plus, Search, TriangleAlert, UtensilsCrossed } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import type { Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { ApiImage } from '@/lib/customer/api-image';
import { nameOf } from '@/lib/customer/localized';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMoney } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { itemState, moved, priceRange, useMenuActions, useMerchantMenu, type MenuCategory, type MenuItem, type MerchantMenu } from '@/lib/merchant/menu';
import { translateDynamic } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';

type Filter = 'soldOut' | 'draft' | 'hidden';
type Tab = 'items' | 'options';

/** M07 — categories and items, availability at a glance, and the way into the item editor. */
export function MenuOverview() {
  const t = useT();
  const href = useHref();
  const { rid, can } = useMerchant();
  const menu = useMerchantMenu(rid);
  const [tab, setTab] = useState<Tab>('items');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [filters, setFilters] = useState<ReadonlySet<Filter>>(new Set());
  const [editing, setEditing] = useState<MenuCategory | 'new' | null>(null);
  const canWrite = can('menu.write');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('nav.menu')}
        className="mb-0"
        actions={
          canWrite ? (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link href={href(`/merchant/${rid}/menu/combos`)}>{t('merchant.combos.title')}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={href(`/merchant/${rid}/menu/import`)}>{t('merchant.menu.import')}</Link>
              </Button>
              <Button asChild>
                <Link href={href(`/merchant/${rid}/menu/items/new`)}>
                  <Plus aria-hidden />
                  {t('merchant.menu.newItem')}
                </Link>
              </Button>
            </div>
          ) : null
        }
      />

      <div role="tablist" aria-label={t('nav.menu')} className="flex gap-1 border-b border-border-subtle">
        {(['items', 'options'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              '-mb-px h-11 border-b-2 px-4 text-body font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
              tab === k ? 'border-brand-700 text-ink-900' : 'border-transparent text-ink-600 hover:text-ink-900',
            )}
          >
            {t(`merchant.menu.tab.${k}`)}
          </button>
        ))}
      </div>

      {menu.isPending ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : menu.isError ? (
        <ErrorState error={menu.error} onRetry={() => menu.refetch()} />
      ) : tab === 'options' ? (
        <OptionsTab menu={menu.data} />
      ) : menu.data.categories.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed />}
          title={t('merchant.menu.emptyTitle')}
          body={t('merchant.menu.emptyBody')}
          action={
            canWrite ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setEditing('new')}>{t('merchant.menu.newCategory')}</Button>
                <Button asChild variant="outline">
                  <Link href={href(`/merchant/${rid}/menu/import`)}>{t('merchant.menu.import')}</Link>
                </Button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <ItemsTab
          menu={menu.data}
          query={query}
          setQuery={setQuery}
          category={category}
          setCategory={setCategory}
          filters={filters}
          setFilters={setFilters}
          onEditCategory={setEditing}
        />
      )}

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        {editing !== null ? (
          <CategoryForm key={editing === 'new' ? 'new' : editing.id} category={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        ) : null}
      </Sheet>
    </div>
  );
}

function ItemsTab({
  menu,
  query,
  setQuery,
  category,
  setCategory,
  filters,
  setFilters,
  onEditCategory,
}: {
  menu: MerchantMenu;
  query: string;
  setQuery: (q: string) => void;
  category: string;
  setCategory: (c: string) => void;
  filters: ReadonlySet<Filter>;
  setFilters: (f: ReadonlySet<Filter>) => void;
  onEditCategory: (c: MenuCategory | 'new') => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const actions = useMenuActions(rid);
  const canWrite = can('menu.write');
  const [announce, setAnnounce] = useState('');

  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      menu.categories
        .filter((c) => category === 'all' || c.id === category)
        .map((c) => ({
          category: c,
          items: c.items.filter((i) => {
            const state = itemState(i);
            if (q && !`${i.nameDa} ${i.nameEn ?? ''} ${i.sku ?? ''}`.toLowerCase().includes(q)) return false;
            if (filters.size === 0) return true;
            return (
              (filters.has('soldOut') && state === 'sold_out') ||
              (filters.has('draft') && state === 'draft') ||
              (filters.has('hidden') && state === 'unavailable')
            );
          }),
        }))
        .filter((g) => g.items.length > 0 || (!q && filters.size === 0)),
    [menu, category, q, filters],
  );

  async function moveCategory(id: string, step: -1 | 1) {
    const ids = moved(
      menu.categories.map((c) => c.id),
      id,
      step,
    );
    if (!ids) return;
    try {
      await actions.orderCategories(ids);
      const c = menu.categories.find((x) => x.id === id)!;
      setAnnounce(t('merchant.menu.movedTo', { name: nameOf(locale, c), position: ids.indexOf(id) + 1 }));
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err) });
    }
  }

  async function moveItem(c: MenuCategory, item: MenuItem, step: -1 | 1) {
    const ids = moved(
      c.items.map((i) => i.id),
      item.id,
      step,
    );
    if (!ids) return;
    try {
      await actions.orderItems(c.id, ids);
      setAnnounce(t('merchant.menu.movedTo', { name: nameOf(locale, item), position: ids.indexOf(item.id) + 1 }));
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err) });
    }
  }

  const toggle = (f: Filter) => {
    const next = new Set(filters);
    if (next.has(f)) next.delete(f);
    else next.add(f);
    setFilters(next);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
      <aside className="flex flex-col gap-4">
        <label className="relative">
          <span className="sr-only">{t('merchant.menu.search')}</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-500" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('merchant.menu.search')} className="pl-9" />
        </label>
        <div className="flex flex-col gap-2 lg:hidden">
          <Field label={t('merchant.menu.categories')}>
            <NativeSelect value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="all">{t('merchant.menu.allCategories')}</option>
              {menu.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {nameOf(locale, c)} ({c.items.length})
                </option>
              ))}
            </NativeSelect>
          </Field>
          {canWrite ? (
            <Button variant="outline" size="sm" className="self-start" onClick={() => onEditCategory('new')}>
              <Plus aria-hidden />
              {t('merchant.menu.newCategory')}
            </Button>
          ) : null}
        </div>
        <nav
          aria-label={t('merchant.menu.categories')}
          className="hidden flex-col gap-1 rounded-lg border border-border-subtle bg-surface p-2 shadow-e1 lg:flex"
        >
          <p className="flex items-center justify-between px-2 py-1 text-caption font-semibold text-ink-600 uppercase">
            {t('merchant.menu.categories')}
            {canWrite ? (
              <IconButton label={t('merchant.menu.newCategory')} size="sm" onClick={() => onEditCategory('new')}>
                <Plus aria-hidden />
              </IconButton>
            ) : null}
          </p>
          <button
            type="button"
            aria-current={category === 'all' ? 'true' : undefined}
            onClick={() => setCategory('all')}
            className={cn(
              'rounded-md px-3 py-2 text-left text-body',
              category === 'all' ? 'bg-brand-100 font-semibold text-brand-900' : 'text-ink-800 hover:bg-surface-sunken',
            )}
          >
            {t('merchant.menu.allCategories')}
          </button>
          {menu.categories.map((c, i) => (
            <div key={c.id} className="group flex items-center gap-1">
              <button
                type="button"
                aria-current={category === c.id ? 'true' : undefined}
                onClick={() => setCategory(c.id)}
                className={cn(
                  'flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-body',
                  category === c.id ? 'bg-brand-100 font-semibold text-brand-900' : 'text-ink-800 hover:bg-surface-sunken',
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  {nameOf(locale, c)}
                  {c.availableWindow ? <Clock aria-label={t('merchant.menu.timeWindow')} className="size-3.5 shrink-0 text-ink-500" /> : null}
                </span>
                <span className="tnum text-caption text-ink-600">{c.items.length}</span>
              </button>
              {canWrite ? (
                <span className="flex">
                  <IconButton
                    label={t('merchant.menu.moveUp', { name: nameOf(locale, c) })}
                    size="sm"
                    disabled={i === 0}
                    onClick={() => moveCategory(c.id, -1)}
                  >
                    <ArrowUp aria-hidden />
                  </IconButton>
                  <IconButton
                    label={t('merchant.menu.moveDown', { name: nameOf(locale, c) })}
                    size="sm"
                    disabled={i === menu.categories.length - 1}
                    onClick={() => moveCategory(c.id, 1)}
                  >
                    <ArrowDown aria-hidden />
                  </IconButton>
                </span>
              ) : null}
            </div>
          ))}
        </nav>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-caption font-semibold text-ink-600 uppercase">{t('merchant.menu.filters')}</legend>
          {(['soldOut', 'hidden', 'draft'] as const).map((f) => (
            <Checkbox key={f} label={t(`merchant.menu.filter.${f}`)} checked={filters.has(f)} onCheckedChange={() => toggle(f)} />
          ))}
        </fieldset>
      </aside>

      <div className="flex flex-col gap-6">
        {shown.length === 0 ? (
          <EmptyState icon={<Search />} title={q ? t('merchant.menu.noMatch', { q: query.trim() }) : t('merchant.menu.noFilterMatch')} />
        ) : (
          shown.map(({ category: c, items }) => (
            <section key={c.id} aria-labelledby={`cat-${c.id}`} className="rounded-lg border border-border-subtle bg-surface shadow-e1">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-5 py-3">
                <div>
                  <h2 id={`cat-${c.id}`} className="text-h3 font-bold text-ink-900">
                    {nameOf(locale, c)}
                  </h2>
                  <p className="text-caption text-ink-600">
                    {t('merchant.order.itemCount', { count: c.items.length })}
                    {c.availableWindow
                      ? ` · ${t('merchant.menu.window', { from: c.availableWindow.from.replace(':', '.'), until: c.availableWindow.until.replace(':', '.') })}`
                      : ''}
                  </p>
                </div>
                {canWrite ? (
                  <Button variant="ghost" size="sm" onClick={() => onEditCategory(c)}>
                    <Pencil aria-hidden />
                    {t('merchant.menu.editCategory')}
                  </Button>
                ) : null}
              </header>
              {items.length === 0 ? (
                <p className="px-5 py-6 text-center text-body text-ink-600">{t('merchant.menu.emptyCategory')}</p>
              ) : (
                <ul className="divide-y divide-border-subtle">
                  {items.map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      first={c.items[0]?.id === item.id}
                      last={c.items.at(-1)?.id === item.id}
                      reorder={canWrite && !q && filters.size === 0}
                      onMove={(step) => moveItem(c, item, step)}
                    />
                  ))}
                </ul>
              )}
            </section>
          ))
        )}
      </div>
    </div>
  );
}

function ItemRow({ item, first, last, reorder, onMove }: { item: MenuItem; first: boolean; last: boolean; reorder: boolean; onMove: (step: -1 | 1) => void }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const actions = useMenuActions(rid);
  const state = itemState(item);
  const { min, max } = priceRange(item);
  const name = nameOf(locale, item);
  const contains = item.allergens.filter((a) => a.level === 'contains');

  async function setAvailability(value: 'available' | 'today' | 'hidden') {
    try {
      if (value === 'available') await actions.setItemAvailability(item.id, { isAvailable: true, soldOutUntil: null });
      else if (value === 'today') await actions.setItemAvailability(item.id, { isAvailable: false, soldOutUntil: 'today' });
      else await actions.setItemAvailability(item.id, { isAvailable: false, soldOutUntil: null });
      toast.success({ title: t(`merchant.menu.availabilitySaved.${value}`, { name }) });
    } catch (err) {
      toast.error({ title: merchantErrorMessage(t, err) });
    }
  }

  const current = item.isAvailable ? 'available' : item.soldOutUntil ? 'today' : 'hidden';

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      {reorder ? (
        <span className="flex flex-col">
          <IconButton label={t('merchant.menu.moveUp', { name })} size="sm" disabled={first} onClick={() => onMove(-1)}>
            <ArrowUp aria-hidden />
          </IconButton>
          <IconButton label={t('merchant.menu.moveDown', { name })} size="sm" disabled={last} onClick={() => onMove(1)}>
            <ArrowDown aria-hidden />
          </IconButton>
        </span>
      ) : null}
      <span aria-hidden className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-sunken text-ink-400">
        {item.image ? (
          <ApiImage image={item.image as Schemas['Image']} size="thumb" alt="" className={cn('size-full object-cover', state !== 'available' && 'grayscale')} />
        ) : (
          <ImageOff className="size-5" />
        )}
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="flex flex-wrap items-center gap-2">
          {can('menu.write') ? (
            <Link href={href(`/merchant/${rid}/menu/items/${item.id}`)} className="font-semibold text-ink-900 underline-offset-4 hover:underline">
              {name}
            </Link>
          ) : (
            <span className="font-semibold text-ink-900">{name}</span>
          )}
          {item.sku ? <span className="text-caption text-ink-500">{item.sku}</span> : null}
          {!item.allergensDeclared ? (
            <span className="inline-flex items-center gap-1 text-caption font-semibold text-warning-ink">
              <TriangleAlert aria-hidden className="size-3.5" />
              {t('merchant.menu.missingAllergens')}
            </span>
          ) : null}
        </p>
        <p className="text-caption text-ink-600">
          {[
            item.variants.length > 1 ? t('merchant.menu.variants', { count: item.variants.length }) : null,
            item.dietaryFlags.map((f) => translateDynamic(t, `merchant.diet.${f}`, f)).join(', ') || null,
            contains.length
              ? contains.map((a) => translateDynamic(t, `kitchen.allergens.${a.code}`, a.code)).join(', ')
              : item.allergensDeclared
                ? t('merchant.menu.noAllergens')
                : null,
            item.soldOutUntil && !item.isAvailable ? t('merchant.menu.soldOutUntil', { time: formatDateTime(item.soldOutUntil, locale) }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <div className="ml-16 flex w-full flex-wrap items-center gap-x-4 gap-y-2 sm:ml-0 sm:w-auto">
        <span className="tnum min-w-24 font-semibold text-ink-900 sm:text-right">
          {min === max ? formatMoney(min, locale) : t('merchant.menu.from', { price: formatMoney(min, locale) })}
        </span>
        <StatusChip domain="menuItem" value={state} size="sm" className="w-28 justify-center" />
        {can('menu.availability.write') ? (
          <label className="w-40">
            <span className="sr-only">{t('merchant.menu.availabilityFor', { name })}</span>
            <NativeSelect value={current} onChange={(e) => setAvailability(e.target.value as 'available' | 'today' | 'hidden')}>
              <option value="available">{t('merchant.menu.availability.available')}</option>
              <option value="today">{t('merchant.menu.availability.today')}</option>
              <option value="hidden">{t('merchant.menu.availability.hidden')}</option>
            </NativeSelect>
          </label>
        ) : null}
      </div>
    </li>
  );
}

function OptionsTab({ menu }: { menu: MerchantMenu }) {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const actions = useMenuActions(rid);
  const href = useHref();
  const canToggle = can('menu.availability.write');
  const manage = can('menu.write') ? (
    <Button asChild variant="outline">
      <Link href={href(`/merchant/${rid}/menu/modifiers`)}>
        <Pencil aria-hidden />
        {t('merchant.groups.manage')}
      </Link>
    </Button>
  ) : null;
  if (menu.modifierGroups.length === 0) return <EmptyState title={t('merchant.menu.noGroups')} action={manage} />;
  return (
    <div className="flex flex-col gap-4">
      {manage ? <div className="flex justify-end">{manage}</div> : null}
      <div className="grid gap-4 xl:grid-cols-2">
        {menu.modifierGroups.map((g) => (
          <section key={g.id} aria-labelledby={`g-${g.id}`} className="rounded-lg border border-border-subtle bg-surface shadow-e1">
            <header className="border-b border-border-subtle px-5 py-3">
              <h2 id={`g-${g.id}`} className="text-h3 font-bold text-ink-900">
                {nameOf(locale, g)}
              </h2>
              <p className="text-caption text-ink-600">
                {g.required ? t('merchant.menu.groupRequired', { min: g.minSelect, max: g.maxSelect }) : t('merchant.menu.groupOptional', { max: g.maxSelect })}
              </p>
            </header>
            <ul className="divide-y divide-border-subtle">
              {g.options.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 px-5 py-2">
                  <span className="text-body text-ink-900">
                    {nameOf(locale, o)}
                    {o.priceDeltaOre ? <span className="tnum text-caption text-ink-600"> +{formatMoney(o.priceDeltaOre, locale)}</span> : null}
                  </span>
                  {canToggle ? (
                    <Switch
                      label={o.isAvailable ? t('merchant.menu.inStock') : t('merchant.menu.soldOut')}
                      checked={o.isAvailable}
                      onCheckedChange={async (on) => {
                        try {
                          await actions.setOptionAvailability(o.id, on);
                        } catch (err) {
                          toast.error({ title: merchantErrorMessage(t, err) });
                        }
                      }}
                    />
                  ) : (
                    <StatusChip domain="menuItem" value={o.isAvailable ? 'available' : 'sold_out'} size="sm" />
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function CategoryForm({ category, onDone }: { category: MenuCategory | null; onDone: () => void }) {
  const t = useT();
  const { rid } = useMerchant();
  const actions = useMenuActions(rid);
  const [nameDa, setNameDa] = useState(category?.nameDa ?? '');
  const [nameEn, setNameEn] = useState(category?.nameEn ?? '');
  const [windowOn, setWindowOn] = useState(!!category?.availableWindow);
  const [from, setFrom] = useState(category?.availableWindow?.from ?? '11:00');
  const [until, setUntil] = useState(category?.availableWindow?.until ?? '15:00');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save() {
    if (!nameDa.trim()) return setError(t('merchant.menu.nameRequired'));
    setBusy(true);
    setError(null);
    const body = { nameDa: nameDa.trim(), nameEn: nameEn.trim() || null, availableWindow: windowOn ? { from, until } : null };
    try {
      if (category) await actions.updateCategory(category.id, body);
      else await actions.createCategory(body);
      toast.success({ title: t('merchant.menu.categorySaved') });
      onDone();
    } catch (err) {
      setError(merchantErrorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!category) return;
    setBusy(true);
    try {
      await actions.deleteCategory(category.id);
      toast.success({ title: t('merchant.menu.categoryDeleted') });
      onDone();
    } catch (err) {
      setConfirmDelete(false);
      setError(isApiError(err) && err.code === 'CATEGORY_NOT_EMPTY' ? t('merchant.menu.categoryNotEmpty') : merchantErrorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={category ? t('merchant.menu.editCategory') : t('merchant.menu.newCategory')}
      footer={
        <div className="flex w-full flex-wrap gap-2">
          {category ? (
            <Button variant="ghost" className="text-danger-ink" onClick={() => setConfirmDelete(true)}>
              {t('merchant.menu.deleteCategory')}
            </Button>
          ) : null}
          <Button className="ml-auto" loading={busy} onClick={save}>
            {t('common.save')}
          </Button>
        </div>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <FormError message={error} />
        <Field label={t('merchant.menu.nameDa')} required>
          <Input value={nameDa} maxLength={80} onChange={(e) => setNameDa(e.target.value)} />
        </Field>
        <Field label={t('merchant.menu.nameEn')} optionalText={t('common.optional')}>
          <Input value={nameEn} maxLength={80} onChange={(e) => setNameEn(e.target.value)} />
        </Field>
        <Switch label={t('merchant.menu.limitTime')} description={t('merchant.menu.limitTimeBody')} checked={windowOn} onCheckedChange={setWindowOn} />
        {windowOn ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('merchant.menu.from_')}>
              <Input type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label={t('merchant.menu.until')}>
              <Input type="time" value={until} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          </div>
        ) : null}
      </form>
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent
          size="sm"
          title={t('merchant.menu.deleteCategoryTitle')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy} onClick={remove}>
                {t('merchant.menu.deleteCategory')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.menu.deleteCategoryBody')}</p>
        </DialogContent>
      </Dialog>
    </SheetContent>
  );
}
