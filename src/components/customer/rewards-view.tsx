'use client';

import Link from 'next/link';
import { Gift, Stamp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { rewardText, useRewards, type StampCard } from '@/lib/customer/rewards';
import { cn } from '@/lib/cn';
import { formatDate, formatMoney } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';

/** Above this many stamps the card shows a bar instead of one box per stamp. */
const MAX_BOXES = 12;

export function Stamps({ stamps, total }: { stamps: number; total: number }) {
  const t = useT();
  const label = t('customer.rewards.progress', { n: stamps, total });
  return (
    <div className="flex flex-col gap-2">
      {total <= MAX_BOXES ? (
        <ol aria-hidden className="flex flex-wrap gap-1.5">
          {Array.from({ length: total }, (_, i) => (
            <li
              key={i}
              className={cn(
                'flex size-9 items-center justify-center rounded-full border-2',
                i < stamps
                  ? 'border-brand-700 bg-brand-700 text-white'
                  : i === total - 1
                    ? 'border-dashed border-brand-600 text-brand-700'
                    : 'border-border-subtle text-ink-300',
              )}
            >
              {i === total - 1 ? <Gift className="size-4" /> : <Stamp className="size-4" />}
            </li>
          ))}
        </ol>
      ) : (
        <div aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-sunken">
          <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.round((stamps / total) * 100)}%` }} />
        </div>
      )}
      <p className="tnum text-caption font-semibold text-ink-800">{label}</p>
    </div>
  );
}

/** F40 — rewards ready to use first, then the running stamp cards. */
export function RewardsView() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const query = useRewards();

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-h1 font-bold text-ink-900">{t('customer.rewards.title')}</h1>
        <p className="text-body text-ink-600">{t('customer.rewards.intro')}</p>
      </header>
      {query.isPending ? (
        <Skeleton className="h-48 rounded-lg" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data.cards.length && !query.data.rewards.length ? (
        <EmptyState
          icon={<Gift />}
          title={t('customer.rewards.emptyTitle')}
          body={t('customer.rewards.emptyBody')}
          action={
            <Button asChild>
              <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
            </Button>
          }
        />
      ) : (
        <>
          {query.data.rewards.length ? (
            <section aria-labelledby="ready-title" className="flex flex-col gap-3">
              <h2 id="ready-title" className="text-h3 font-bold text-ink-900">
                {t('customer.rewards.ready')}
              </h2>
              <ul className="grid gap-3 md:grid-cols-2">
                {query.data.rewards.map((r) => (
                  <li key={r.id} className="flex flex-col gap-3 rounded-lg border border-brand-600/40 bg-brand-50 p-4">
                    <div>
                      <p className="text-body-lg font-bold text-ink-900">{rewardText(t, locale, r)}</p>
                      <p className="text-body text-ink-800">{r.restaurant.name}</p>
                    </div>
                    <p className="text-caption text-ink-700">
                      {r.validUntil ? t('customer.rewards.validUntil', { date: formatDate(r.validUntil, locale) }) : null} {t('customer.rewards.howToUse')}
                    </p>
                    <Button asChild size="sm" className="self-start">
                      <Link href={href(`/r/${r.restaurant.slug}`)}>{t('customer.rewards.orderNow')}</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {query.data.cards.length ? (
            <section aria-labelledby="cards-title" className="flex flex-col gap-3">
              <h2 id="cards-title" className="text-h3 font-bold text-ink-900">
                {t('customer.rewards.cards')}
              </h2>
              <ul className="grid gap-3 md:grid-cols-2">
                {query.data.cards.map((card) => (
                  <li key={card.restaurant.id} className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 shadow-e1">
                    <p className="text-body-lg font-bold text-ink-900">
                      <Link href={href(`/r/${card.restaurant.slug}`)} className="hover:underline">
                        {card.restaurant.name}
                      </Link>
                    </p>
                    <Stamps stamps={card.stamps} total={card.ordersRequired} />
                    <CardTerms card={card} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function CardTerms({ card }: { card: StampCard }) {
  const t = useT();
  const locale = useLocale();
  return (
    <p className="text-caption text-ink-600">
      {t('customer.rewards.terms', { n: card.ordersRequired, reward: rewardText(t, locale, card.reward) })}
      {card.minOrderOre ? ` ${t('customer.rewards.minOrder', { amount: formatMoney(card.minOrderOre, locale) })}` : ''}
    </p>
  );
}
