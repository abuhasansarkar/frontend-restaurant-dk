'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ApiImage } from '@/lib/customer/api-image';
import { Textarea } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { useAddToOrder } from '@/lib/customer/add-to-order';
import {
  choiceLabel,
  comboChoices,
  comboUnitOre,
  initialPicks,
  missingSlots,
  setPick,
  slotCount,
  slotRule,
  type ComboPicks,
  type ComboSlot,
  type PublicCombo,
} from '@/lib/customer/combo';
import { customerErrorMessage } from '@/lib/customer/errors';
import { descriptionOf, nameOf } from '@/lib/customer/localized';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { useLocale, useT } from '@/i18n/client';
import { AgeNotice, useAgeBlocked } from './age-limit';
import { QtyStepper } from './qty-stepper';

const choiceRow =
  'flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-3 py-2 hover:bg-surface-sunken has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50';

/**
 * C05 for a combo (F28): pick the parts slot by slot, then add the bundle to the cart. A slot
 * with one pick is a radio group; several picks are checkboxes; a slot that allows the same part
 * more than once ("2 × Cola") has a stepper per part.
 */
export function ComboDialog({ combo, open, onOpenChange }: { combo: PublicCombo; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <ComboDialogBody combo={combo} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function ComboDialogBody({ combo, onDone }: { combo: PublicCombo; onDone: () => void }) {
  const t = useT();
  const locale = useLocale();
  const add = useAddToOrder();
  const blocked = useAgeBlocked(combo.minAge);
  const name = nameOf(locale, combo);
  const description = descriptionOf(locale, combo);
  const [picks, setPicks] = useState<ComboPicks>(() => initialPicks(combo));
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const missing = missingSlots(combo, picks);
  const unitOre = comboUnitOre(combo, picks);
  const contains = combo.allergens.filter((a) => a.level === 'contains');
  const mayContain = combo.allergens.filter((a) => a.level === 'may_contain');

  async function submit() {
    if (missing.length) {
      setShowErrors(true);
      document.getElementById(`slot-${missing[0]!.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    setError(null);
    try {
      await add.add({ comboId: combo.id, choices: comboChoices(combo, picks), qty, note: note.trim() || undefined });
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
        <ApiImage image={combo.image} size="full" alt="" loading="eager" className="aspect-[16/9] w-full rounded-lg" />
        <p className="text-body text-ink-800">
          {description ? `${description} · ` : null}
          <span className="tnum font-semibold text-ink-900">{t('customer.combo.price', { price: formatMoney(combo.priceOre, locale) })}</span>
        </p>
        <FormError message={error} />
        <AgeNotice minAge={combo.minAge} />

        {combo.slots.map((slot) => (
          <SlotField key={slot.id} slot={slot} picks={picks} invalid={showErrors && slotCount(picks, slot.id) < slot.minSelect} onPick={setPicks} />
        ))}

        <label className="flex flex-col gap-1.5">
          <span className="text-body font-semibold text-ink-900">{t('customer.item.note')}</span>
          <Textarea value={note} maxLength={200} rows={2} placeholder={t('customer.item.notePlaceholder')} onChange={(e) => setNote(e.target.value)} />
        </label>

        <section aria-labelledby="combo-allergens-title" className="rounded-lg bg-surface-sunken p-4">
          <h3 id="combo-allergens-title" className="text-body font-semibold text-ink-900">
            {t('customer.item.allergens')}
          </h3>
          {combo.allergens.length === 0 ? (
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
          {combo.allergensDependOnChoices ? <p className="mt-2 text-caption text-ink-600">{t('customer.combo.allergensDepend')}</p> : null}
          <p className="mt-2 text-caption text-ink-600">{t('customer.restaurant.allergenNotice')}</p>
        </section>
      </div>
    </DialogContent>
  );
}

function SlotField({
  slot,
  picks,
  invalid,
  onPick,
}: {
  slot: ComboSlot;
  picks: ComboPicks;
  invalid: boolean;
  onPick: (update: (prev: ComboPicks) => ComboPicks) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const count = slotCount(picks, slot.id);
  const full = count >= slot.maxSelect;
  const rule = slotRule(slot);
  const hintId = `slot-${slot.id}-hint`;
  const repeat = slot.allowRepeat && slot.maxSelect > 1;
  const pick = (choiceId: string, qty: number) => onPick((prev) => setPick(prev, slot, choiceId, qty));

  return (
    <fieldset id={`slot-${slot.id}`} aria-describedby={hintId} aria-invalid={invalid || undefined} className="flex flex-col gap-1">
      <legend className="mb-1 flex w-full items-center justify-between gap-2 text-body-lg font-semibold text-ink-900">
        {nameOf(locale, slot)}
        <span className={cn('rounded-full bg-surface-sunken px-2 py-0.5 text-caption font-semibold text-ink-800', invalid && 'bg-danger-tint text-danger-ink')}>
          {t('customer.item.required')}
        </span>
      </legend>
      <p id={hintId} className={cn('mb-1 text-caption', invalid ? 'font-semibold text-danger-ink' : 'text-ink-600')}>
        {t(`customer.item.${rule.key}`, rule.values)}
        {slot.maxSelect > 1 ? ` · ${t('customer.combo.picked', { n: count, max: slot.maxSelect })}` : null}
      </p>
      {slot.choices.map((choice) => {
        const value = picks[slot.id]?.[choice.id] ?? 0;
        const label = choiceLabel(locale, choice);
        const supplement = choice.supplementOre ? <span className="tnum text-body text-ink-800">+{formatMoney(choice.supplementOre, locale)}</span> : null;
        if (repeat) {
          return (
            <div key={choice.id} className="flex min-h-12 items-center gap-3 rounded-md px-3 py-2">
              <span className="flex-1 text-body text-ink-900">{label}</span>
              {supplement}
              <QtyStepper size="sm" min={0} max={value + (slot.maxSelect - count)} value={value} label={label} onChange={(n) => pick(choice.id, n)} />
            </div>
          );
        }
        const checked = value > 0;
        return (
          <label key={choice.id} className={choiceRow}>
            <input
              type={slot.maxSelect === 1 ? 'radio' : 'checkbox'}
              name={`slot-${slot.id}`}
              className="size-5 accent-brand-700"
              checked={checked}
              disabled={!checked && full && slot.maxSelect > 1}
              onChange={() => pick(choice.id, checked && slot.maxSelect > 1 ? 0 : 1)}
            />
            <span className="flex-1 text-body text-ink-900">{label}</span>
            {supplement}
          </label>
        );
      })}
    </fieldset>
  );
}
