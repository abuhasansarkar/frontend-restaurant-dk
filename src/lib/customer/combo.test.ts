import { describe, expect, it } from 'vitest';
import { comboChoices, comboHasSupplements, comboPartsText, comboUnitOre, initialPicks, missingSlots, setPick, slotCount, type PublicCombo } from './combo';

const choice = (id: string, nameDa: string, supplementOre = 0, variant: string | null = null) => ({
  id,
  itemId: `item-${id}`,
  nameDa,
  nameEn: null,
  variant: variant ? { id: `v-${id}`, nameDa: variant, nameEn: null } : null,
  supplementOre,
});

const combo = {
  id: 'combo',
  categoryId: null,
  nameDa: 'Pizzamenu',
  nameEn: 'Pizza deal',
  descriptionDa: null,
  descriptionEn: null,
  priceOre: 11900,
  fromPriceOre: 11900,
  allergens: [],
  allergensDependOnChoices: true,
  dietaryFlags: [],
  slots: [
    {
      id: 'pizza',
      nameDa: 'Pizza',
      nameEn: null,
      minSelect: 1,
      maxSelect: 1,
      allowRepeat: false,
      choices: [choice('marg', 'Margherita', 0, 'Stor'), choice('pep', 'Pepperoni', 1000, 'Stor')],
    },
    {
      id: 'dips',
      nameDa: 'Dip',
      nameEn: null,
      minSelect: 0,
      maxSelect: 2,
      allowRepeat: false,
      choices: [choice('garlic', 'Hvidløg'), choice('chili', 'Chili'), choice('bbq', 'BBQ', 500)],
    },
    { id: 'drinks', nameDa: 'Drikke', nameEn: null, minSelect: 2, maxSelect: 2, allowRepeat: true, choices: [choice('cola', 'Cola')] },
  ],
} as unknown as PublicCombo;

const [pizza, dips, drinks] = combo.slots as [PublicCombo['slots'][number], PublicCombo['slots'][number], PublicCombo['slots'][number]];

describe('combo picks', () => {
  it('fills a slot that has only one possible answer', () => {
    expect(initialPicks(combo)).toEqual({ drinks: { cola: 2 } });
  });

  it('swaps the choice in a single-pick slot', () => {
    let picks = setPick({}, pizza, 'marg', 1);
    picks = setPick(picks, pizza, 'pep', 1);
    expect(picks.pizza).toEqual({ pep: 1 });
  });

  it('stops a multi-pick slot at its maximum and never repeats without allowRepeat', () => {
    let picks = setPick({}, dips, 'garlic', 3);
    expect(picks.dips).toEqual({ garlic: 1 });
    picks = setPick(picks, dips, 'chili', 1);
    picks = setPick(picks, dips, 'bbq', 1);
    expect(picks.dips).toEqual({ garlic: 1, chili: 1 });
    picks = setPick(picks, dips, 'garlic', 0);
    expect(slotCount(picks, 'dips')).toBe(1);
  });

  it('caps repeats at the slot maximum', () => {
    expect(setPick({}, drinks, 'cola', 5).drinks).toEqual({ cola: 2 });
  });

  it('reports slots below their minimum', () => {
    expect(missingSlots(combo, initialPicks(combo)).map((s) => s.id)).toEqual(['pizza']);
    expect(missingSlots(combo, setPick(initialPicks(combo), pizza, 'marg', 1))).toEqual([]);
  });

  it('prices the combo with supplements × quantity and builds the cart body in slot order', () => {
    let picks = setPick(initialPicks(combo), dips, 'bbq', 1);
    picks = setPick(picks, pizza, 'pep', 1);
    expect(comboUnitOre(combo, picks)).toBe(11900 + 1000 + 500);
    expect(comboChoices(combo, picks)).toEqual([
      { slotId: 'pizza', choiceId: 'pep', qty: 1 },
      { slotId: 'dips', choiceId: 'bbq', qty: 1 },
      { slotId: 'drinks', choiceId: 'cola', qty: 2 },
    ]);
    expect(comboHasSupplements(combo)).toBe(true);
  });

  it('describes the parts of a combo line', () => {
    const line = {
      components: [
        { nameDa: 'Pepperoni', nameEn: null, variant: { id: 'v', nameDa: 'Stor', nameEn: 'Large' }, qty: 1 },
        { nameDa: 'Cola', nameEn: null, variant: null, qty: 2 },
      ],
    } as Parameters<typeof comboPartsText>[1];
    expect(comboPartsText('da', line)).toBe('Pepperoni (Stor), 2 × Cola');
    expect(comboPartsText('en', line)).toBe('Pepperoni (Large), 2 × Cola');
    expect(comboPartsText('da', null)).toBeNull();
  });
});
