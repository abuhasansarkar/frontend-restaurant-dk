'use client';

import { ApiImage } from '@/lib/customer/api-image';
import Link from 'next/link';
import { ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { cartItemCount, useCart, useRemoveLine, useUpdateLine, type CartGroup } from '@/lib/customer/cart';
import { customerErrorMessage } from '@/lib/customer/errors';
import { comboPartsText } from '@/lib/customer/combo';
import { nameOf } from '@/lib/customer/localized';
import { beforeTotalOre, offerEndText, savedOre } from '@/lib/customer/offers';
import { formatMoney } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';
import { BeforePrice, OfferBadge } from './offer';
import { QtyStepper } from './qty-stepper';

/** Lines of one restaurant with steppers (cart rail, cart page). */
export function CartLines({ group, compact }: { group: CartGroup; compact?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const update = useUpdateLine();
  const remove = useRemoveLine();
  const busy = update.isPending || remove.isPending;
  const fail = (error: unknown) => toast.error({ title: customerErrorMessage(t, error) });

  return (
    <ul className="flex flex-col divide-y divide-border-subtle">
      {group.lines.map((line) => {
        const name = nameOf(locale, line);
        const details = [
          line.variant ? nameOf(locale, line.variant) : null,
          ...line.options.map((o) => nameOf(locale, o)),
          comboPartsText(locale, line.combo),
        ].filter(Boolean);
        const before = beforeTotalOre(line);
        return (
          <li key={line.id} className="flex animate-rise-in gap-3 py-3">
            {line.image ? (
              <span className={`relative shrink-0 overflow-hidden rounded-md bg-surface-sunken ${compact ? 'size-12' : 'size-16'}`}>
                <ApiImage image={line.image} size="thumb" alt="" className="absolute inset-0 size-full" />
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold text-ink-900">
                {name}
                {!line.available ? (
                  <span className="ml-2 rounded bg-danger-tint px-1.5 py-0.5 text-caption font-semibold text-danger-ink">{t('customer.cart.unavailable')}</span>
                ) : null}
              </p>
              {line.forName ? <p className="text-caption font-semibold text-brand-800">{t('customer.group.for', { name: line.forName })}</p> : null}
              {details.length ? <p className="text-caption text-ink-600">{details.join(', ')}</p> : null}
              {line.offer ? (
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-600">
                  <OfferBadge offer={line.offer} />
                  {line.offer.endsAt && !group.scheduledFor ? offerEndText(t, locale, line.offer.endsAt) : null}
                </p>
              ) : null}
              {line.note ? <p className="text-caption italic text-ink-600">“{line.note}”</p> : null}
              <QtyStepper
                className="mt-2"
                size="sm"
                value={line.qty}
                label={name}
                disabled={busy}
                onChange={(qty) => update.mutate({ lineId: line.id, qty }, { onError: fail })}
                onRemove={() => remove.mutate(line.id, { onError: fail })}
              />
            </div>
            <p className={`tnum shrink-0 text-right font-semibold text-ink-900 ${compact ? 'text-caption' : 'text-body'}`}>
              {formatMoney(line.lineTotalOre, locale)}
              {before ? <BeforePrice ore={before} className="block text-caption" /> : null}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** "Du sparer 24,75 kr.": what offers with a before price take off these lines. */
export function OfferSaving({ lines, past }: { lines: Parameters<typeof savedOre>[0]; past?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const saved = savedOre(lines);
  if (!saved) return null;
  return (
    <p className="tnum text-caption font-semibold text-success-ink">
      {t(past ? 'customer.offer.saved' : 'customer.offer.saving', { amount: formatMoney(saved, locale) })}
    </p>
  );
}

/** C04 right rail (xl): this restaurant's lines, subtotal and the way to checkout. */
export function CartRail({ restaurantId }: { restaurantId: string }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const cart = useCart();
  const group = cart.data?.groups.find((g) => g.restaurant.id === restaurantId);
  const count = cartItemCount(cart.data);

  return (
    <aside
      aria-labelledby="rail-title"
      className="sticky top-20 flex max-h-[calc(100dvh-6rem)] flex-col rounded-lg border border-border-subtle bg-surface shadow-e1"
    >
      <h2 id="rail-title" className="border-b border-border-subtle px-4 py-3 text-h3 font-bold text-ink-900">
        {t('customer.restaurant.yourOrder')}
      </h2>
      {group?.lines.length ? (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-4">
            <CartLines group={group} compact />
          </div>
          <div className="flex flex-col gap-3 border-t border-border-subtle p-4">
            <p className="tnum flex justify-between text-body font-semibold text-ink-900">
              <span>{t('customer.cart.subtotal')}</span>
              <span>{formatMoney(group.subtotalOre, locale)}</span>
            </p>
            <OfferSaving lines={group.lines} />
            {group.minOrderOre && group.subtotalOre < group.minOrderOre ? (
              <p className="text-caption text-warning-ink">
                {t('customer.cart.minOrderMissing', { amount: formatMoney(group.minOrderOre - group.subtotalOre, locale) })}
              </p>
            ) : null}
            <Button asChild block size="lg">
              <Link href={href('/cart')}>{t('customer.cart.view')}</Link>
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center text-caption text-ink-600">
          <ShoppingBag aria-hidden className="size-8 text-ink-500" />
          {t('customer.restaurant.emptyRail')}
          {count ? (
            <Link href={href('/cart')} className="mt-2 font-semibold text-brand-800 hover:underline">
              {t('customer.cart.view')} ({count})
            </Link>
          ) : null}
        </div>
      )}
    </aside>
  );
}

/** Below xl: a floating bar with the whole cart's count and total, linking to /cart. */
export function CartBar({ className }: { className?: string }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const cart = useCart();
  const count = cartItemCount(cart.data);
  if (!count || !cart.data) return null;
  return (
    <div data-bottom-bar="cart" className={`fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 px-4 md:bottom-4 ${className ?? ''}`}>
      <Link
        href={href('/cart')}
        className="mx-auto flex h-14 max-w-xl items-center gap-3 rounded-full bg-brand-700 px-5 text-white shadow-e3 hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        <span className="tnum flex size-8 items-center justify-center rounded-full bg-white/20 text-caption font-bold">{count}</span>
        <span className="flex-1 font-semibold">{t('customer.cart.view')}</span>
        <span className="tnum font-semibold">{formatMoney(cart.data.subtotalOre, locale)}</span>
      </Link>
    </div>
  );
}
