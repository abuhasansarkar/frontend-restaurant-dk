'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import type { Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translate';
import { formatMoney } from '@/lib/format';

/** F40: stamp cards and the rewards earned with them. */
export type Rewards = paths['/api/v1/me/rewards']['get']['responses'][200]['content']['application/json'];
export type Reward = Rewards['rewards'][number];
export type StampCard = Rewards['cards'][number];

export function useRewards(enabled = true) {
  return useQuery({
    queryKey: ['rewards'],
    enabled,
    queryFn: async () => (await api.GET('/api/v1/me/rewards')).data as Rewards,
  });
}

/** "50 kr. rabat" / "20 % rabat (højst 75 kr.)" */
export function rewardText(
  t: Translate,
  locale: Locale,
  r: { type: 'fixed' | 'percent'; amountOre: number | null; percent: number | null; maxDiscountOre: number | null },
): string {
  if (r.type === 'fixed') return t('customer.rewards.fixed', { amount: formatMoney(r.amountOre ?? 0, locale) });
  return r.maxDiscountOre
    ? t('customer.rewards.percentMax', { percent: r.percent ?? 0, amount: formatMoney(r.maxDiscountOre, locale) })
    : t('customer.rewards.percent', { percent: r.percent ?? 0 });
}
