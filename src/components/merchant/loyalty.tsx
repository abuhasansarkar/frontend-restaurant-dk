'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/card';
import { Switch } from '@/components/ui/checkbox';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { api, type Schemas } from '@/lib/api/client';
import { rewardText } from '@/lib/customer/rewards';
import { formatMoney, formatNumber } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { kroner, parseKroner } from '@/lib/merchant/money';
import { useLocale, useT } from '@/i18n/client';

type Loyalty = Schemas['LoyaltyProgram'];
/** Backend config/loyalty.ts and its validator. */
const LIMITS = { orders: [2, 50], days: [7, 365], maxMinOrderOre: 1_000_000, maxRewardOre: 100_000 } as const;
const card = 'flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';
const loyaltyKey = (rid: string) => ['merchant', rid, 'loyalty'] as const;

/** `/merchant/[rid]/marketing/loyalty` (F40): a stamp for every order, a discount when the card is full. */
export function LoyaltyPage() {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const loyalty = useQuery({
    queryKey: loyaltyKey(rid),
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/loyalty', { params: { path: { restaurantId: rid } } })).data!,
  });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('merchant.loyalty.title')} description={t('merchant.loyalty.intro')} />
      {loyalty.isPending ? (
        <Skeleton className="h-96 max-w-3xl rounded-lg" />
      ) : loyalty.isError ? (
        <ErrorState error={loyalty.error} onRetry={() => void loyalty.refetch()} variant="page" />
      ) : (
        <div className="flex max-w-3xl flex-col gap-6">
          {loyalty.data.program ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard label={t('merchant.loyalty.customers')} value={formatNumber(loyalty.data.stats.customers, locale)} />
              <StatCard label={t('merchant.loyalty.earned')} value={formatNumber(loyalty.data.stats.rewardsEarned, locale)} />
              <StatCard label={t('merchant.loyalty.used')} value={formatNumber(loyalty.data.stats.rewardsUsed, locale)} />
            </div>
          ) : null}
          <LoyaltyForm key={loyalty.data.program?.version ?? 0} loyalty={loyalty.data} />
        </div>
      )}
    </div>
  );
}

function LoyaltyForm({ loyalty }: { loyalty: Loyalty }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const queryClient = useQueryClient();
  const p = loyalty.program;
  const [active, setActive] = useState(p?.active ?? true);
  const [orders, setOrders] = useState(String(p?.ordersRequired ?? 10));
  const [minOrder, setMinOrder] = useState(p?.minOrderOre ? kroner(p.minOrderOre) : '');
  const [type, setType] = useState<'fixed' | 'percent'>(p?.rewardType ?? 'fixed');
  const [amount, setAmount] = useState(p?.rewardAmountOre ? kroner(p.rewardAmountOre) : '');
  const [percent, setPercent] = useState(p?.rewardPercent ? String(p.rewardPercent) : '');
  const [cap, setCap] = useState(p?.rewardMaxOre ? kroner(p.rewardMaxOre) : '');
  const [days, setDays] = useState(String(p?.rewardValidDays ?? 90));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const whole = (value: string, [min, max]: readonly [number, number]) => {
    const n = /^\d+$/.test(value.trim()) ? Number(value) : NaN;
    return n >= min && n <= max ? n : null;
  };
  const money = (value: string, max: number) => {
    const ore = parseKroner(value);
    return ore !== null && ore > 0 && ore <= max ? ore : null;
  };
  const v = {
    orders: whole(orders, LIMITS.orders),
    days: whole(days, LIMITS.days),
    minOrder: minOrder.trim() ? money(minOrder, LIMITS.maxMinOrderOre) : 0,
    amount: type === 'fixed' ? money(amount, LIMITS.maxRewardOre) : null,
    percent: type === 'percent' ? whole(percent, [1, 100]) : null,
    cap: type === 'percent' && cap.trim() ? money(cap, LIMITS.maxRewardOre) : null,
  };
  const problems = {
    orders: v.orders === null ? t('merchant.loyalty.errors.range', { min: LIMITS.orders[0], max: LIMITS.orders[1] }) : undefined,
    days: v.days === null ? t('merchant.loyalty.errors.range', { min: LIMITS.days[0], max: LIMITS.days[1] }) : undefined,
    minOrder: v.minOrder === null ? t('merchant.loyalty.errors.amount', { max: formatMoney(LIMITS.maxMinOrderOre, locale) }) : undefined,
    amount: type === 'fixed' && v.amount === null ? t('merchant.loyalty.errors.amount', { max: formatMoney(LIMITS.maxRewardOre, locale) }) : undefined,
    percent: type === 'percent' && v.percent === null ? t('merchant.loyalty.errors.range', { min: 1, max: 100 }) : undefined,
    cap:
      type === 'percent' && cap.trim() && v.cap === null ? t('merchant.loyalty.errors.amount', { max: formatMoney(LIMITS.maxRewardOre, locale) }) : undefined,
  };
  const valid = Object.values(problems).every((x) => !x);

  async function save() {
    setTried(true);
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.PUT('/api/v1/merchant/restaurants/{restaurantId}/loyalty', {
        params: { path: { restaurantId: rid } },
        body: {
          version: p?.version ?? 0,
          active,
          ordersRequired: v.orders!,
          minOrderOre: v.minOrder!,
          rewardType: type,
          rewardAmountOre: v.amount,
          rewardPercent: v.percent,
          rewardMaxOre: v.cap,
          rewardValidDays: v.days!,
        },
      });
      queryClient.setQueryData(loyaltyKey(rid), data);
      toast.success({ title: t(active ? 'merchant.loyalty.savedOn' : 'merchant.loyalty.savedOff') });
    } catch (err) {
      setError(merchantErrorMessage(t, err, { VERSION_CONFLICT: 'merchant.loyalty.errors.version' }));
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <FormError message={error} />
      <Switch
        label={<span className="font-semibold">{t('merchant.loyalty.active')}</span>}
        description={t('merchant.loyalty.activeHint')}
        checked={active}
        onCheckedChange={setActive}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('merchant.loyalty.orders')} required error={tried ? problems.orders : undefined}>
          <Input inputMode="numeric" value={orders} onChange={(e) => setOrders(e.target.value)} />
        </Field>
        <Field
          label={t('merchant.loyalty.minOrder')}
          optionalText={t('common.optional')}
          hint={t('merchant.loyalty.minOrderHint')}
          error={tried ? problems.minOrder : undefined}
        >
          <Input inputMode="decimal" trailing="kr." value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 font-semibold text-ink-900">{t('merchant.loyalty.reward')}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {(['fixed', 'percent'] as const).map((x) => (
            <label key={x} className="flex min-h-11 items-center gap-2">
              <input type="radio" name="reward-type" checked={type === x} onChange={() => setType(x)} className="size-4 accent-brand-700" />
              <span className="text-body text-ink-900">{t(`merchant.loyalty.types.${x}`)}</span>
            </label>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {type === 'fixed' ? (
            <Field label={t('merchant.loyalty.amount')} required error={tried ? problems.amount : undefined}>
              <Input inputMode="decimal" trailing="kr." value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
          ) : (
            <>
              <Field label={t('merchant.loyalty.percent')} required error={tried ? problems.percent : undefined}>
                <Input inputMode="numeric" trailing="%" value={percent} onChange={(e) => setPercent(e.target.value)} />
              </Field>
              <Field label={t('merchant.loyalty.cap')} optionalText={t('common.optional')} error={tried ? problems.cap : undefined}>
                <Input inputMode="decimal" trailing="kr." value={cap} onChange={(e) => setCap(e.target.value)} />
              </Field>
            </>
          )}
          <Field label={t('merchant.loyalty.days')} required error={tried ? problems.days : undefined}>
            <Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
        </div>
      </fieldset>
      {valid ? (
        <Alert tone="info" title={t('merchant.loyalty.preview')}>
          {t('customer.rewards.terms', {
            n: v.orders!,
            reward: rewardText(t, locale, { type, amountOre: v.amount, percent: v.percent, maxDiscountOre: v.cap }),
          })}
          {v.minOrder ? ` ${t('customer.rewards.minOrder', { amount: formatMoney(v.minOrder, locale) })}` : ''}
        </Alert>
      ) : null}
      <p className="text-caption text-ink-600">{t('merchant.loyalty.changeNote')}</p>
      <Button type="submit" className="self-start" loading={busy}>
        {t('common.save')}
      </Button>
    </form>
  );
}
