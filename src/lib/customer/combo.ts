import type { Locale } from '@/i18n/config';
import type { Schemas } from '@/lib/api/client';
import { nameOf } from './localized';
import type { PublicMenu } from './menu';

/**
 * Combo / meal deals (F28): a fixed price for a bundle whose parts the customer picks from slots
 * ("Choose a pizza", "Choose a drink"). Price = combo price + each picked part's supplement × qty.
 */
export type PublicCombo = NonNullable<PublicMenu['combos']>[number];
export type ComboSlot = PublicCombo['slots'][number];
export type ComboChoice = ComboSlot['choices'][number];

/** Picked quantity per choice, per slot: `{ [slotId]: { [choiceId]: qty } }`. */
export type ComboPicks = Record<string, Record<string, number>>;

/** Parts picked in a slot (the sum of quantities). */
export function slotCount(picks: ComboPicks, slotId: string): number {
  return Object.values(picks[slotId] ?? {}).reduce((n, q) => n + q, 0);
}

/**
 * The starting picks: a slot with exactly one choice and a fixed count is filled in, so a
 * customer never has to tick the only option there is.
 */
export function initialPicks(combo: PublicCombo): ComboPicks {
  const picks: ComboPicks = {};
  for (const slot of combo.slots) {
    const only = slot.choices.length === 1 ? slot.choices[0] : undefined;
    if (only && slot.minSelect === slot.maxSelect && (slot.minSelect === 1 || slot.allowRepeat)) {
      picks[slot.id] = { [only.id]: slot.minSelect };
    }
  }
  return picks;
}

/**
 * Sets one choice's quantity, within the slot's rules: a single-pick slot swaps the choice;
 * without `allowRepeat` a choice counts at most once; the slot never goes over `maxSelect`.
 */
export function setPick(picks: ComboPicks, slot: ComboSlot, choiceId: string, qty: number): ComboPicks {
  const current = { ...(picks[slot.id] ?? {}) };
  if (slot.maxSelect === 1) return { ...picks, [slot.id]: qty > 0 ? { [choiceId]: 1 } : {} };
  const others = slotCount(picks, slot.id) - (current[choiceId] ?? 0);
  const capped = Math.max(0, Math.min(qty, slot.allowRepeat ? slot.maxSelect - others : 1, slot.maxSelect - others));
  if (capped > 0) current[choiceId] = capped;
  else delete current[choiceId];
  return { ...picks, [slot.id]: current };
}

/** Slots that still need more parts. */
export function missingSlots(combo: PublicCombo, picks: ComboPicks): ComboSlot[] {
  return combo.slots.filter((s) => slotCount(picks, s.id) < s.minSelect);
}

/** One combo's price with the picked parts. */
export function comboUnitOre(combo: PublicCombo, picks: ComboPicks): number {
  let ore = combo.priceOre;
  for (const slot of combo.slots) {
    for (const choice of slot.choices) ore += choice.supplementOre * (picks[slot.id]?.[choice.id] ?? 0);
  }
  return ore;
}

/** The body for `POST /cart/items`, parts in slot order. */
export function comboChoices(combo: PublicCombo, picks: ComboPicks): { slotId: string; choiceId: string; qty: number }[] {
  return combo.slots.flatMap((slot) =>
    slot.choices.filter((c) => (picks[slot.id]?.[c.id] ?? 0) > 0).map((c) => ({ slotId: slot.id, choiceId: c.id, qty: picks[slot.id]![c.id]! })),
  );
}

/** "Choose 1", "Choose up to 3", "Choose 1–2": the same wording as an item's option groups. */
export function slotRule(slot: ComboSlot): { key: 'chooseExactly' | 'chooseBetween'; values: Record<string, number> } {
  if (slot.minSelect === slot.maxSelect) return { key: 'chooseExactly', values: { n: slot.minSelect } };
  return { key: 'chooseBetween', values: { min: slot.minSelect, max: slot.maxSelect } };
}

/** Whether the shown price is a "from" price (some part costs extra). */
export function comboHasSupplements(combo: PublicCombo): boolean {
  return combo.slots.some((s) => s.choices.some((c) => c.supplementOre > 0));
}

/** "Margherita (Stor)" / "2 × Cola". */
export function choiceLabel(
  locale: Locale,
  choice: { nameDa: string | null; nameEn: string | null; variant: { nameDa: string; nameEn: string | null } | null },
  qty = 1,
) {
  const name = nameOf(locale, choice) + (choice.variant ? ` (${nameOf(locale, choice.variant)})` : '');
  return qty > 1 ? `${qty} × ${name}` : name;
}

type ComboLine = Pick<Schemas['ComboLine'], 'components'>;

/** The parts of a combo in the cart or on an order, as one line: "Pepperoni (Stor), Cola 0,5 l". */
export function comboPartsText(locale: Locale, combo: ComboLine | null | undefined): string | null {
  if (!combo?.components?.length) return null;
  return combo.components.map((c) => choiceLabel(locale, c, c.qty)).join(', ');
}
