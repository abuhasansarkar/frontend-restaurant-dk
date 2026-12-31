'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { ApiImage } from '@/lib/customer/api-image';
import { useAddToOrder } from '@/lib/customer/add-to-order';
import { customerErrorMessage } from '@/lib/customer/errors';
import { descriptionOf, nameOf } from '@/lib/customer/localized';
import type { MenuItem } from '@/lib/customer/menu';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { useLocale, useT } from '@/i18n/client';
import { FormError } from '@/components/auth/form-error';
import { AgeNotice, useAgeBlocked } from './age-limit';
import { BeforePrice, ItemPrice, OfferBadge, OfferTime } from './offer';
import { QtyStepper } from './qty-stepper';

type Group = MenuItem['modifierGroups'][number];

function groupRule(t: ReturnType<typeof useT>, g: Group): string {
  if (g.minSelect > 0 && g.minSelect === g.maxSelect) return t('customer.item.chooseExactly', { n: g.minSelect });
  if (g.minSelect > 0) return t('customer.item.chooseBetween', { min: g.minSelect, max: g.maxSelect });
  return t('customer.item.chooseUpTo', { n: g.maxSelect });
}

const choiceRow =
  'flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-3 py-2 hover:bg-surface-sunken has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50';

/**
 * C05 — choose variant, options, quantity and a note, then add to the cart. Groups with
 * `maxSelect` 1 are radios; others are checkboxes that stop at the maximum.
 */
export function ItemDialog({ item, open, onOpenChange }: { item: MenuItem; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <ItemDialogBody item={item} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function ItemDialogBody({ item, onDone }: { item: MenuItem; onDone: () => void }) {
  const t = useT();
  const locale = useLocale();
  const add = useAddToOrder();
  const blocked = useAgeBlocked(item.minAge);
  const name = nameOf(locale, item);
  const description = descriptionOf(locale, item);
  const [variantId, setVariantId] = useState(() => (item.variants.find((v) => v.isDefault) ?? item.variants[0])?.id ?? null);
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const variant = item.variants.find((v) => v.id === variantId);
  const optionIds = Object.values(chosen).flat();
  const optionsOre = item.modifierGroups
    .flatMap((g) => g.options)
    .filter((o) => optionIds.includes(o.id))
    .reduce((sum, o) => sum + o.priceDeltaOre, 0);
  const unitOre = (variant?.priceOre ?? item.priceOre) + optionsOre;
  const missing = item.modifierGroups.filter((g) => (chosen[g.id]?.length ?? 0) < g.minSelect);
  const contains = item.allergens.filter((a) => a.level === 'contains');
  const mayContain = item.allergens.filter((a) => a.level === 'may_contain');

  function toggle(g: Group, optionId: string) {
    setChosen((prev) => {
      const current = prev[g.id] ?? [];
      if (g.maxSelect === 1) return { ...prev, [g.id]: [optionId] };
      if (current.includes(optionId)) return { ...prev, [g.id]: current.filter((id) => id !== optionId) };
      if (current.length >= g.maxSelect) return prev;
      return { ...prev, [g.id]: [...current, optionId] };
    });
  }

  async function submit() {
    if (missing.length) {
      setShowErrors(true);
      document.getElementById(`group-${missing[0]!.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    setError(null);
    try {
      await add.add({
        itemId: item.id,
        variantId: variantId ?? undefined,
        optionIds,
        qty,
        note: note.trim() || undefined,
      });
      toast.success({ title: t('customer.item.added', { name }) });
      onDone();
    } catch (err) {
      setError(customerErrorMessage(t, err));
    }
  }

  return (
    <DialogContent
      title={name}
      size="lg"
      className="p-0"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <QtyStepper value={qty} onChange={setQty} label={name} />
          <Button size="lg" className="flex-1 sm:flex-none" loading={add.isPending} disabled={blocked} onClick={submit}>
            {t('customer.item.add', { price: formatMoney(unitOre * qty, locale) })}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        {item.image ? <ApiImage image={item.image} size="full" alt="" loading="eager" className="aspect-[16/9] w-full rounded-lg" /> : null}
        {description ? <p className="text-body text-ink-800">{description}</p> : null}
        {item.offer ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-danger-tint px-4 py-3 text-body-lg font-semibold text-ink-900">
            <OfferBadge offer={item.offer} />
            <ItemPrice item={item} />
            <OfferTime item={item} />
          </div>
        ) : item.upcomingOffer ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-surface-sunken px-4 py-3">
            <OfferBadge offer={item.upcomingOffer} />
            <OfferTime item={item} />
          </div>
        ) : null}
        <FormError message={error} />
        <AgeNotice minAge={item.minAge} />

        {item.variants.length > 1 ? (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 flex w-full items-center justify-between text-body-lg font-semibold text-ink-900">
              {t('customer.item.size')}
              <span className="rounded-full bg-surface-sunken px-2 py-0.5 text-caption font-semibold text-ink-800">{t('customer.item.required')}</span>
            </legend>
            {item.variants.map((v) => (
              <label key={v.id} className={choiceRow}>
                <input type="radio" name="variant" className="size-5 accent-brand-700" checked={variantId === v.id} onChange={() => setVariantId(v.id)} />
                <span className="flex-1 text-body text-ink-900">{nameOf(locale, v)}</span>
                <span className="tnum text-body text-ink-800">
                  {v.beforePriceOre ? <BeforePrice ore={v.beforePriceOre} className="mr-2 text-caption" /> : null}
                  {formatMoney(v.priceOre, locale)}
                </span>
              </label>
            ))}
          </fieldset>
        ) : null}

        {item.modifierGroups.map((g) => {
          const picked = chosen[g.id] ?? [];
          const invalid = showErrors && picked.length < g.minSelect;
          const full = g.maxSelect > 1 && picked.length >= g.maxSelect;
          const hintId = `group-${g.id}-hint`;
          return (
            <fieldset key={g.id} id={`group-${g.id}`} aria-describedby={hintId} aria-invalid={invalid || undefined} className="flex flex-col gap-1">
              <legend className="mb-1 flex w-full items-center justify-between gap-2 text-body-lg font-semibold text-ink-900">
                {nameOf(locale, g)}
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-caption font-semibold',
                    g.minSelect > 0 ? 'bg-surface-sunken text-ink-800' : 'text-ink-500',
                    invalid && 'bg-danger-tint text-danger-ink',
                  )}
                >
                  {g.minSelect > 0 ? t('customer.item.required') : t('customer.item.optional')}
                </span>
              </legend>
              <p id={hintId} className={cn('mb-1 text-caption', invalid ? 'font-semibold text-danger-ink' : 'text-ink-600')}>
                {groupRule(t, g)}
              </p>
              {g.options.map((o) => {
                const checked = picked.includes(o.id);
                return (
                  <label key={o.id} className={choiceRow}>
                    <input
                      type={g.maxSelect === 1 ? 'radio' : 'checkbox'}
                      name={`group-${g.id}`}
                      className="size-5 accent-brand-700"
                      checked={checked}
                      disabled={!checked && full}
                      onChange={() => toggle(g, o.id)}
                    />
                    <span className="flex-1 text-body text-ink-900">{nameOf(locale, o)}</span>
                    {o.priceDeltaOre ? <span className="tnum text-body text-ink-800">+{formatMoney(o.priceDeltaOre, locale)}</span> : null}
                  </label>
                );
              })}
            </fieldset>
          );
        })}

        <label className="flex flex-col gap-1.5">
          <span className="text-body font-semibold text-ink-900">{t('customer.item.note')}</span>
          <Textarea value={note} maxLength={200} rows={2} placeholder={t('customer.item.notePlaceholder')} onChange={(e) => setNote(e.target.value)} />
        </label>

        <section aria-labelledby="allergens-title" className="rounded-lg bg-surface-sunken p-4">
          <h3 id="allergens-title" className="text-body font-semibold text-ink-900">
            {t('customer.item.allergens')}
          </h3>
          {item.allergens.length === 0 ? (
            <p className="mt-1 text-caption text-ink-600">{t('customer.item.noAllergens')}</p>
          ) : (
            <dl className="mt-1 flex flex-col gap-1 text-caption text-ink-800">
              {contains.length ? (
                <div>
                  <dt className="inline font-semibold">{t('customer.item.contains')}: </dt>
                  <dd className="inline">{contains.map((a) => nameOf(locale, a)).join(', ')}</dd>
                </div>
              ) : null}
              {mayContain.length ? (
                <div>
                  <dt className="inline font-semibold">{t('customer.item.mayContain')}: </dt>
                  <dd className="inline">{mayContain.map((a) => nameOf(locale, a)).join(', ')}</dd>
                </div>
              ) : null}
            </dl>
          )}
          <p className="mt-2 text-caption text-ink-600">{t('customer.restaurant.allergenNotice')}</p>
        </section>
      </div>
    </DialogContent>
  );
}
