'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { MerchantMenu } from './menu';

export type Combo = Schemas['Combo'];
export type ComboSlot = Combo['slots'][number];
export type ComboChoice = ComboSlot['choices'][number];

export const COMBO_SLOTS_MAX = 6;
export const COMBO_SELECT_MAX = 5;
export const COMBO_CHOICES_MAX = 50;

export const combosKey = (rid: string) => ['merchant', rid, 'combos'] as const;

export function useCombos(rid: string) {
  return useQuery({
    queryKey: combosKey(rid),
    queryFn: async () =>
      (
        (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/menu/combos', { params: { path: { restaurantId: rid } } })).data as unknown as {
          items: Combo[];
        }
      ).items,
  });
}

/** Why customers cannot order a combo right now, if they cannot. */
export type ComboProblem = { kind: 'deleted' | 'undeclared'; slot: string; item: string } | { kind: 'noChoice'; slot: string };

export function comboProblems(combo: Pick<Combo, 'slots'>, menu: MerchantMenu | undefined): ComboProblem[] {
  const items = new Map((menu?.categories ?? []).flatMap((c) => c.items).map((i) => [i.id, i]));
  const problems: ComboProblem[] = [];
  for (const slot of combo.slots) {
    let available = 0;
    for (const c of slot.choices) {
      const item = items.get(c.itemId);
      if (!item || c.item?.deleted) problems.push({ kind: 'deleted', slot: slot.nameDa, item: c.item?.nameDa ?? '?' });
      else if (!item.allergensDeclared) problems.push({ kind: 'undeclared', slot: slot.nameDa, item: item.nameDa });
      else if (item.isAvailable) available++;
    }
    // With repeats allowed one available choice can fill every pick.
    const needed = slot.allowRepeat ? Math.min(1, slot.minSelect) : slot.minSelect;
    if (available < needed && slot.choices.length) problems.push({ kind: 'noChoice', slot: slot.nameDa });
  }
  return problems;
}
