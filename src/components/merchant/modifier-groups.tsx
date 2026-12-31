'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ListPlus, Plus, Search, Trash2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button, IconButton } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { api } from '@/lib/api/client';
import { nameOf } from '@/lib/customer/localized';
import { cn } from '@/lib/cn';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { menuKey, useMenuActions, useMerchantMenu, type MerchantMenu, type ModifierGroup } from '@/lib/merchant/menu';
import { kroner, parseKroner } from '@/lib/merchant/money';
import type { MessageKey, Translate } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';

const MAX_OPTIONS = 100;
const MAX_DELTA_ORE = 10_000_000;

const ERRORS: Partial<Record<string, MessageKey>> = {
  MODIFIER_RULE_INVALID: 'merchant.groups.errors.MODIFIER_RULE_INVALID',
  LIMIT_REACHED: 'merchant.groups.errors.LIMIT_REACHED',
};

/** "Påkrævet · vælg én", "Valgfri · op til 3", … — the rule as the customer meets it. */
export function ruleSummary(t: Translate, min: number, max: number): string {
  if (min >= 1)
    return min === max
      ? max === 1
        ? t('merchant.groups.rule.pickOne')
        : t('merchant.groups.rule.pickExactly', { n: max })
      : t('merchant.groups.rule.required', { min, max });
  return max === 1 ? t('merchant.groups.rule.optionalOne') : t('merchant.groups.rule.optional', { max });
}

type Selection = string | 'new' | null;

/** M09 — reusable option groups: names, selection rule, options with price and stock, and where they are used. */
export function ModifierGroups() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid } = useMerchant();
  const menu = useMerchantMenu(rid);
  const [selected, setSelected] = useState<Selection>(null);
  const [query, setQuery] = useState('');
  const back = href(`/merchant/${rid}/menu`);

  const groups = useMemo(() => menu.data?.modifierGroups ?? [], [menu.data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => [g.nameDa, g.nameEn ?? '', ...g.options.map((o) => o.nameDa)].some((s) => s.toLowerCase().includes(q)));
  }, [groups, query]);

  // Wide screens always show a group: the first, until another is picked.
  const current: Selection = selected === 'new' ? 'new' : (groups.find((g) => g.id === selected)?.id ?? null);

  if (menu.isPending) return <Skeleton className="h-[32rem] rounded-lg" />;
  if (menu.isError) return <ErrorState error={menu.error} onRetry={() => menu.refetch()} variant="page" />;
  const group = current && current !== 'new' ? groups.find((g) => g.id === current)! : null;
  const fallback = current ?? groups[0]?.id ?? 'new';

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PageHeader
        className="mb-0"
        title={t('merchant.groups.title')}
        description={t('merchant.groups.intro')}
        breadcrumb={[{ label: t('nav.menu'), href: back }, { label: t('merchant.groups.title') }]}
        backHref={back}
        backLabel={t('nav.menu')}
        actions={
          <Button onClick={() => setSelected('new')}>
            <Plus aria-hidden />
            {t('merchant.groups.new')}
          </Button>
        }
      />

      {groups.length === 0 && current !== 'new' ? (
        <EmptyState
          icon={<ListPlus aria-hidden />}
          title={t('merchant.groups.emptyTitle')}
          body={t('merchant.groups.emptyBody')}
          action={<Button onClick={() => setSelected('new')}>{t('merchant.groups.new')}</Button>}
        />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
          {/* List: always on wide screens; on narrow ones only until a group is opened. */}
          <nav aria-label={t('merchant.groups.title')} className={cn('flex flex-col gap-3', current !== null && 'max-lg:hidden')}>
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('merchant.groups.search')}
              aria-label={t('merchant.groups.search')}
              leading={<Search aria-hidden className="size-4" />}
            />
            {shown.length === 0 && query.trim() ? <p className="px-1 text-body text-ink-600">{t('merchant.groups.noMatch', { q: query.trim() })}</p> : null}
            <ul className="flex flex-col gap-2">
              {shown.map((g) => {
                const active = g.id === fallback;
                return (
                  <li key={g.id}>
                    <button
                      type="button"
                      aria-current={active ? 'true' : undefined}
                      onClick={() => setSelected(g.id)}
                      className={cn(
                        'flex w-full flex-col gap-0.5 rounded-lg border bg-surface px-4 py-3 text-left shadow-e1 transition-colors hover:border-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                        active ? 'border-brand-600 lg:bg-brand-50' : 'border-border-subtle',
                      )}
                    >
                      <span className="text-body font-semibold text-ink-900">{nameOf(locale, g)}</span>
                      <span className="text-caption text-ink-600">
                        {ruleSummary(t, g.minSelect, g.maxSelect)} · {t('merchant.groups.optionCount', { count: g.options.length })}
                      </span>
                      <span className="text-caption text-ink-600">
                        {g.affectedItemCount ? t('merchant.groups.usedByCount', { count: g.affectedItemCount }) : t('merchant.groups.notUsed')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className={cn(current === null && 'max-lg:hidden')}>
            {current !== null ? (
              <Button variant="link" className="mb-3 lg:hidden" onClick={() => setSelected(null)}>
                <ArrowLeft aria-hidden />
                {t('merchant.groups.allGroups')}
              </Button>
            ) : null}
            <GroupEditor
              key={fallback}
              menu={menu.data}
              group={fallback === 'new' ? null : (group ?? groups.find((g) => g.id === fallback) ?? null)}
              onSaved={(id) => setSelected(id)}
              onDeleted={() => setSelected(null)}
              onCancel={() => setSelected(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface OptionRow {
  key: string;
  id?: string;
  nameDa: string;
  nameEn: string;
  delta: string;
  isAvailable: boolean;
}

interface GroupForm {
  nameDa: string;
  nameEn: string;
  min: string;
  max: string;
  options: OptionRow[];
}

let keySeq = 0;
const newKey = () => `o${++keySeq}`;
const blankOption = (): OptionRow => ({ key: newKey(), nameDa: '', nameEn: '', delta: '0,00', isAvailable: true });

function initialForm(group: ModifierGroup | null): GroupForm {
  return {
    nameDa: group?.nameDa ?? '',
    nameEn: group?.nameEn ?? '',
    min: String(group?.minSelect ?? 0),
    max: String(group?.maxSelect ?? 1),
    options: group
      ? group.options.map((o) => ({
          key: o.id,
          id: o.id,
          nameDa: o.nameDa,
          nameEn: o.nameEn ?? '',
          delta: kroner(o.priceDeltaOre),
          isAvailable: o.isAvailable,
        }))
      : [blankOption(), blankOption()],
  };
}

/** Comparable form: availability is saved at once, so it never makes the form dirty. */
const comparable = (f: GroupForm) => JSON.stringify({ ...f, options: f.options.map((o) => [o.id, o.nameDa, o.nameEn, o.delta]) });

function GroupEditor({
  menu,
  group,
  onSaved,
  onDeleted,
  onCancel,
}: {
  menu: MerchantMenu;
  group: ModifierGroup | null;
  onSaved: (id: string) => void;
  onDeleted: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const queryClient = useQueryClient();
  const actions = useMenuActions(rid);
  const initial = useMemo(() => initialForm(group), [group]);
  const [form, setForm] = useState<GroupForm>(initial);
  const [errors, setErrors] = useState<Partial<Record<'nameDa' | 'rule' | 'options', string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = comparable(form) !== comparable(initial);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const usedBy = useMemo(
    () => (group ? menu.categories.flatMap((c) => c.items).filter((i) => i.modifierGroupIds.includes(group.id)) : []),
    [group, menu.categories],
  );
  const min = Number.parseInt(form.min, 10);
  const max = Number.parseInt(form.max, 10);
  const ruleValid = Number.isInteger(min) && Number.isInteger(max) && min >= 0 && max >= 1 && max >= min;
  const summary = ruleValid ? ruleSummary(t, min, max) : t('merchant.groups.ruleInvalid');

  const setOptions = (update: (rows: OptionRow[]) => OptionRow[]) => setForm((f) => ({ ...f, options: update(f.options) }));
  const patchOption = (i: number, patch: Partial<OptionRow>) => setOptions((rows) => rows.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  function validate() {
    const errs: typeof errors = {};
    if (!form.nameDa.trim()) errs.nameDa = t('merchant.menu.nameRequired');
    const options: { row: OptionRow; deltaOre: number }[] = [];
    for (const row of form.options) {
      const ore = parseKroner(row.delta || '0');
      if (!row.nameDa.trim() || ore === null || ore > MAX_DELTA_ORE) errs.options = t('merchant.groups.optionInvalid');
      else options.push({ row, deltaOre: ore });
    }
    if (form.options.length === 0) errs.options = t('merchant.groups.needOption');
    if (!ruleValid) errs.rule = t('merchant.groups.ruleInvalid');
    else if (min > form.options.length) errs.rule = t('merchant.groups.minTooHigh', { count: form.options.length });
    else if (max > form.options.length) errs.rule = t('merchant.groups.maxTooHigh', { count: form.options.length });
    setErrors(errs);
    return Object.keys(errs).length ? null : options;
  }

  async function save() {
    const options = validate();
    if (!options) return;
    setBusy(true);
    setError(null);
    const P = { restaurantId: rid };
    const fields = { nameDa: form.nameDa.trim(), nameEn: form.nameEn.trim() || null, minSelect: min, maxSelect: max };
    const body = (o: { row: OptionRow; deltaOre: number }) => ({ nameDa: o.row.nameDa.trim(), nameEn: o.row.nameEn.trim() || null, priceDeltaOre: o.deltaOre });
    try {
      if (!group) {
        const { data } = await api.POST('/api/v1/merchant/restaurants/{restaurantId}/menu/modifier-groups', {
          params: { path: P },
          body: { ...fields, options: options.map(body) },
        });
        await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
        toast.success({ title: t('merchant.groups.created') });
        setForm(initial);
        const id = (data as { id?: string } | undefined)?.id;
        if (id) onSaved(id);
        return;
      }
      const G = { ...P, groupId: group.id };
      const before = new Map(group.options.map((o) => [o.id, o]));
      // New options first and removals last, so the rule holds at every step (min ≤ options).
      for (const o of options.filter((o) => !o.row.id))
        await api.POST('/api/v1/merchant/restaurants/{restaurantId}/menu/modifier-groups/{groupId}/options', { params: { path: G }, body: body(o) });
      if (fields.nameDa !== group.nameDa || fields.nameEn !== group.nameEn || min !== group.minSelect || max !== group.maxSelect)
        await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/menu/modifier-groups/{groupId}', { params: { path: G }, body: fields });
      for (const o of options) {
        const old = o.row.id ? before.get(o.row.id) : undefined;
        const next = body(o);
        if (old && (old.nameDa !== next.nameDa || (old.nameEn ?? null) !== next.nameEn || old.priceDeltaOre !== next.priceDeltaOre))
          await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/menu/modifier-groups/{groupId}/options/{optionId}', {
            params: { path: { ...G, optionId: old.id } },
            body: next,
          });
      }
      const keep = new Set(options.map((o) => o.row.id).filter(Boolean));
      for (const o of group.options.filter((o) => !keep.has(o.id)))
        await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/menu/modifier-groups/{groupId}/options/{optionId}', {
          params: { path: { ...G, optionId: o.id } },
        });
      await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
      const fresh = queryClient.getQueryData<MerchantMenu>(menuKey(rid))?.modifierGroups.find((g) => g.id === group.id);
      if (fresh) setForm(initialForm(fresh));
      toast.success({ title: t('merchant.groups.saved') });
    } catch (err) {
      setError(merchantErrorMessage(t, err, ERRORS));
      await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!group) return;
    setBusy(true);
    try {
      await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/menu/modifier-groups/{groupId}', {
        params: { path: { restaurantId: rid, groupId: group.id } },
      });
      await queryClient.invalidateQueries({ queryKey: menuKey(rid) });
      toast.success({ title: t('merchant.groups.deleted', { name: group.nameDa }) });
      setConfirmDelete(false);
      onDeleted();
    } catch (err) {
      setConfirmDelete(false);
      setError(merchantErrorMessage(t, err, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(row: OptionRow, on: boolean) {
    if (!row.id) return;
    setOptions((rows) => rows.map((o) => (o.key === row.key ? { ...o, isAvailable: on } : o)));
    try {
      await actions.setOptionAvailability(row.id, on);
      toast.success({ title: t(on ? 'merchant.groups.backInStock' : 'merchant.groups.nowSoldOut', { name: row.nameDa }) });
    } catch (err) {
      setOptions((rows) => rows.map((o) => (o.key === row.key ? { ...o, isAvailable: !on } : o)));
      toast.error({ title: merchantErrorMessage(t, err) });
    }
  }

  const title = group ? nameOf(locale, group) : t('merchant.groups.new');
  return (
    <section aria-labelledby="group-title" className="flex flex-col gap-5 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <h2 id="group-title" className="text-h2 font-bold text-ink-900">
        {title}
      </h2>
      <FormError message={error} />
      {group && group.affectedItemCount > 1 ? <Alert tone="info">{t('merchant.groups.appliesTo', { count: group.affectedItemCount })}</Alert> : null}

      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={t('merchant.menu.nameDa')} required error={errors.nameDa}>
            <Input
              value={form.nameDa}
              maxLength={60}
              placeholder={t('merchant.groups.namePlaceholder')}
              onChange={(e) => setForm((f) => ({ ...f, nameDa: e.target.value }))}
            />
          </Field>
          <Field label={t('merchant.menu.nameEn')} optionalText={t('common.optional')}>
            <Input value={form.nameEn} maxLength={60} onChange={(e) => setForm((f) => ({ ...f, nameEn: e.target.value }))} />
          </Field>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-body font-semibold text-ink-900">{t('merchant.groups.rule.title')}</legend>
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t('merchant.groups.min')} className="w-28">
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={MAX_OPTIONS}
                value={form.min}
                aria-describedby="rule-summary"
                onChange={(e) => setForm((f) => ({ ...f, min: e.target.value }))}
              />
            </Field>
            <Field label={t('merchant.groups.max')} className="w-28">
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_OPTIONS}
                value={form.max}
                aria-describedby="rule-summary"
                onChange={(e) => setForm((f) => ({ ...f, max: e.target.value }))}
              />
            </Field>
          </div>
          <p id="rule-summary" aria-live="polite" className={cn('text-body font-semibold', ruleValid ? 'text-ink-800' : 'text-danger-ink')}>
            {t('merchant.groups.customerSees')}: {summary}
          </p>
          {errors.rule ? <p className="text-caption font-semibold text-danger-ink">{errors.rule}</p> : null}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-body font-semibold text-ink-900">{t('merchant.groups.options')}</legend>
          {errors.options ? <p className="text-caption font-semibold text-danger-ink">{errors.options}</p> : null}
          <div
            aria-hidden
            className="grid grid-cols-[minmax(0,1fr)_6.5rem_2.5rem] gap-2 text-caption font-semibold text-ink-600 md:grid-cols-[1fr_1fr_7rem_9.5rem_2.5rem]"
          >
            <span>{t('merchant.menu.nameDa')}</span>
            <span className="max-md:hidden">{t('merchant.menu.nameEn')}</span>
            <span>{t('merchant.groups.delta')}</span>
            <span className="max-md:hidden">{t('merchant.groups.stock')}</span>
          </div>
          {form.options.map((row, i) => (
            <div
              key={row.key}
              className="grid grid-cols-[minmax(0,1fr)_6.5rem_2.5rem] items-center gap-2 max-md:border-b max-md:border-border-subtle max-md:pb-3 md:grid-cols-[1fr_1fr_7rem_9.5rem_2.5rem]"
            >
              <Input
                value={row.nameDa}
                maxLength={60}
                aria-label={t('merchant.groups.optionName', { n: i + 1 })}
                onChange={(e) => patchOption(i, { nameDa: e.target.value })}
              />
              <Input
                value={row.nameEn}
                maxLength={60}
                aria-label={t('merchant.groups.optionNameEn', { n: i + 1 })}
                placeholder={t('merchant.menu.nameEn')}
                className="max-md:col-span-2 max-md:row-start-2 md:placeholder:text-transparent"
                onChange={(e) => patchOption(i, { nameEn: e.target.value })}
              />
              <Input
                inputMode="decimal"
                value={row.delta}
                aria-label={t('merchant.groups.deltaFor', { n: i + 1 })}
                onChange={(e) => patchOption(i, { delta: e.target.value })}
              />
              <div className="max-md:col-start-1 max-md:row-start-3">
                {row.id && can('menu.availability.write') ? (
                  <Switch
                    label={row.isAvailable ? t('merchant.menu.inStock') : t('merchant.menu.soldOut')}
                    checked={row.isAvailable}
                    onCheckedChange={(on) => void toggle(row, on)}
                  />
                ) : (
                  <span className="text-caption text-ink-600">{row.id ? null : t('merchant.groups.newOption')}</span>
                )}
              </div>
              <IconButton
                type="button"
                label={t('merchant.groups.removeOption', { name: row.nameDa || String(i + 1) })}
                disabled={form.options.length <= 1}
                className="max-md:col-start-3 max-md:row-start-1"
                onClick={() => setOptions((rows) => rows.filter((o) => o.key !== row.key))}
              >
                <Trash2 aria-hidden />
              </IconButton>
            </div>
          ))}
          <p className="text-caption text-ink-600">{t('merchant.groups.deltaHint')}</p>
          <Button
            type="button"
            variant="link"
            className="self-start"
            disabled={form.options.length >= MAX_OPTIONS}
            onClick={() => setOptions((rows) => [...rows, blankOption()])}
          >
            <Plus aria-hidden />
            {t('merchant.groups.addOption')}
          </Button>
        </fieldset>
      </form>

      {group ? (
        <div className="flex flex-col gap-2 border-t border-border-subtle pt-4">
          <h3 className="text-body font-semibold text-ink-900">
            {usedBy.length ? t('merchant.groups.usedByCount', { count: usedBy.length }) : t('merchant.groups.notUsed')}
          </h3>
          {usedBy.length ? (
            <ul className="flex flex-wrap gap-2">
              {usedBy.map((i) => (
                <li key={i.id}>
                  <Link
                    href={href(`/merchant/${rid}/menu/items/${i.id}`)}
                    className="inline-flex min-h-9 items-center rounded-full border border-border-subtle px-3 text-caption font-semibold text-ink-800 hover:border-brand-600 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-600"
                  >
                    {nameOf(locale, i)}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-caption text-ink-600">{t('merchant.groups.unusedHint')}</p>
          )}
        </div>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center gap-2 border-t border-border-subtle bg-surface/95 px-4 py-3 shadow-e3 backdrop-blur md:left-20 xl:left-66">
        {group ? (
          <Button type="button" variant="ghost" className="text-danger-ink" onClick={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden />
            <span className="max-sm:sr-only">{t('merchant.groups.delete')}</span>
          </Button>
        ) : null}
        <span className="ml-auto text-caption text-ink-600">{dirty ? t('merchant.item.unsaved') : ''}</span>
        {dirty || !group ? (
          <Button
            variant="outline"
            onClick={() => {
              setForm(initial);
              setErrors({});
              setError(null);
              if (!group) onCancel();
            }}
          >
            {group ? t('merchant.groups.discard') : t('common.cancel')}
          </Button>
        ) : null}
        <Button loading={busy} disabled={!dirty && !!group} onClick={save}>
          {t('common.save')}
        </Button>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent
          size="sm"
          title={t('merchant.groups.deleteTitle', { name: group?.nameDa ?? '' })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy} onClick={remove}>
                {usedBy.length ? t('merchant.groups.deleteUsed') : t('merchant.groups.delete')}
              </Button>
            </>
          }
        >
          {usedBy.length ? (
            <div className="flex flex-col gap-2 text-body text-ink-800">
              <p>{t('merchant.groups.deleteUsedBody', { count: usedBy.length })}</p>
              <ul className="list-disc pl-5">
                {usedBy.slice(0, 8).map((i) => (
                  <li key={i.id}>{nameOf(locale, i)}</li>
                ))}
                {usedBy.length > 8 ? <li>{t('merchant.groups.andMore', { count: usedBy.length - 8 })}</li> : null}
              </ul>
            </div>
          ) : (
            <p className="text-body text-ink-800">{t('merchant.groups.deleteBody')}</p>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
