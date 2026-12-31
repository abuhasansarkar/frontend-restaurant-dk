'use client';

import { Tag } from 'lucide-react';
import { cn } from '@/lib/cn';
import { nameOf } from '@/lib/customer/localized';
import { displayPrice, type MenuItem } from '@/lib/customer/menu';
import { offerEndText, upcomingOfferText } from '@/lib/customer/offers';
import { formatMoney } from '@/lib/format';
import { useLocale, useT } from '@/i18n/client';

/** The red tag of an offer (F42): its name, or just "Tilbud". Only phrasing content, so it also fits inside a button. */
export function OfferBadge({ offer, className }: { offer?: { nameDa: string; nameEn: string | null }; className?: string }) {
  const t = useT();
  const locale = useLocale();
  return (
    <span className={cn('inline-flex h-5 max-w-full items-center gap-1 rounded-full bg-danger px-2 text-[0.75rem] font-semibold text-white', className)}>
      <Tag aria-hidden className="size-3 shrink-0" />
      <span className="truncate">{offer ? nameOf(locale, offer) : t('customer.offer.badge')}</span>
    </span>
  );
}

/** ⚖️ The struck price: pass only a before price from the API. */
export function BeforePrice({ ore, className }: { ore: number; className?: string }) {
  const t = useT();
  const locale = useLocale();
  return (
    <s className={cn('tnum font-normal text-ink-600', className)}>
      <span className="sr-only">{t('customer.offer.before')} </span>
      {formatMoney(ore, locale)}
    </s>
  );
}

/** What a dish costs now, with its before price when there is one. */
export function ItemPrice({ item }: { item: MenuItem }) {
  const t = useT();
  const locale = useLocale();
  const price = displayPrice(item);
  const text = formatMoney(price.ore, locale);
  return (
    <span className="tnum inline-flex flex-wrap items-baseline gap-x-2">
      <span className={item.offer ? 'text-danger-ink' : undefined}>{price.from ? t('customer.restaurant.from', { price: text }) : text}</span>
      {price.beforeOre ? <BeforePrice ore={price.beforeOre} className="text-caption" /> : null}
    </span>
  );
}

/** "Slutter kl. 17.00" while an offer runs, or when today's starts. */
export function OfferTime({ item, className }: { item: MenuItem; className?: string }) {
  const t = useT();
  const locale = useLocale();
  if (!item.offer && !item.upcomingOffer) return null;
  return (
    <span className={cn('tnum block text-caption', item.offer ? 'font-semibold text-danger-ink' : 'text-ink-600', className)}>
      {item.offer ? offerEndText(t, locale, item.offer.endsAt) : upcomingOfferText(t, locale, item.upcomingOffer!)}
    </span>
  );
}
