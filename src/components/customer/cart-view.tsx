'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, MapPin, ShoppingBag, Trash2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button, IconButton } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { RestaurantLogo } from './restaurant-images';
import { cartItemCount, useCart, useRemoveRestaurant, useSetPrefs, useSyncCartAddress, type CartGroup } from '@/lib/customer/cart';
import { customerErrorMessage } from '@/lib/customer/errors';
import { useGroupOrder, type HostGroup } from '@/lib/customer/group-order';
import { nameOf } from '@/lib/customer/localized';
import { useLocationState } from '@/lib/customer/location';
import { useHydrated } from '@/lib/use-hydrated';
import { cn } from '@/lib/cn';
import { formatDateTime, formatEtaRange, formatMoney } from '@/lib/format';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { AddressDialog } from './address-pill';
import { CartLines, OfferSaving } from './cart-rail';
import { GroupOrderButton } from './group-order-panel';

type Issue = CartGroup['issues'][number];

/** One line of copy for a cart issue; the minimum-order one says how much is missing. */
export function useIssueText() {
  const t = useT();
  const locale = useLocale();
  return (issue: Issue) => {
    if (issue.code === 'BELOW_MIN_ORDER' && issue.missingOre) {
      return t('customer.cart.minOrderMissing', { amount: formatMoney(issue.missingOre, locale) });
    }
    if (issue.code === 'RESTAURANT_CLOSED' && issue.nextOpenAt) {
      return `${t('customer.cart.issue.RESTAURANT_CLOSED')} ${t('customer.restaurant.opensNext', { when: formatDateTime(issue.nextOpenAt, locale) })}`;
    }
    if (issue.code === 'PRICE_CHANGED' && issue.reason === 'OFFER_ENDED' && issue.offer && issue.unitPriceOre) {
      return t('customer.offer.ended', { name: nameOf(locale, issue.offer), price: formatMoney(issue.unitPriceOre, locale) });
    }
    return t(`customer.cart.issue.${issue.code}` as MessageKey);
  };
}

/** C07 — the cart, grouped per restaurant, with issues and totals. */
export function CartView() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const cart = useCart();
  const location = useLocationState();
  const syncing = useSyncCartAddress(cart.data, location?.address);
  const [addressOpen, setAddressOpen] = useState(false);
  const hydrated = useHydrated();

  if (cart.isPending || !hydrated) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-64 rounded-lg" />
      </div>
    );
  }
  if (cart.isError) return <ErrorState variant="page" error={cart.error} onRetry={() => cart.refetch()} />;

  const data = cart.data;
  const count = cartItemCount(data);
  // A group order nobody has added food to yet: it has no card of its own below.
  const waiting = data.groupOrders.filter((o) => !data.groups.some((g) => g.restaurant.id === o.restaurantId));
  if (!count) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyState
          variant="page"
          icon={<ShoppingBag />}
          title={t('customer.cart.emptyTitle')}
          body={t('customer.cart.emptyBody')}
          action={
            <Button asChild>
              <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
            </Button>
          }
        />
        {waiting.map((o) => (
          <WaitingGroup key={o.token} group={o} />
        ))}
      </div>
    );
  }

  const hasDelivery = data.groups.some((g) => g.fulfilment === 'delivery');
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-h1 font-bold text-ink-900">{t('customer.cart.title')}</h1>
        <p className="text-body text-ink-600">{t('customer.cart.itemCount', { count })}</p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="flex flex-col gap-4">
          {hasDelivery ? (
            <section className="flex flex-wrap items-center gap-3 rounded-lg border border-border-subtle bg-surface p-4">
              <MapPin aria-hidden className="size-5 text-brand-700" />
              <div className="min-w-0 flex-1">
                <p className="text-caption font-semibold text-ink-600">{t('customer.checkout.address')}</p>
                <p className="text-body text-ink-900">
                  {data.address
                    ? `${data.address.street} ${data.address.houseNo}, ${data.address.postcode} ${data.address.city}`
                    : syncing.isPending
                      ? '…'
                      : t('customer.cart.issue.ADDRESS_REQUIRED')}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setAddressOpen(true)}>
                {t(data.address ? 'customer.address.change' : 'customer.address.choose')}
              </Button>
              <AddressDialog exact open={addressOpen} onOpenChange={setAddressOpen} />
            </section>
          ) : null}
          {data.groups.length > 1 ? <Alert tone="info">{t('customer.cart.multiNote', { count: data.groups.length })}</Alert> : null}
          {data.groups.map((group) => (
            <GroupCard key={group.restaurant.id} group={group} />
          ))}
          {waiting.map((o) => (
            <WaitingGroup key={o.token} group={o} />
          ))}
        </div>

        <aside
          aria-labelledby="cart-summary"
          className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1 lg:sticky lg:top-20"
        >
          <h2 id="cart-summary" className="text-h3 font-bold text-ink-900">
            {t('customer.checkout.summary')}
          </h2>
          <dl className="tnum flex flex-col gap-2 text-body text-ink-800">
            <div className="flex justify-between">
              <dt>{t('customer.cart.subtotal')}</dt>
              <dd>{formatMoney(data.subtotalOre, locale)}</dd>
            </div>
            {hasDelivery ? (
              <div className="flex justify-between">
                <dt>{t('customer.cart.deliveryFee')}</dt>
                <dd>{formatMoney(data.deliveryFeeOre, locale)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-border-subtle pt-2 text-body-lg font-bold text-ink-900">
              <dt>{t('customer.cart.total')}</dt>
              <dd>{formatMoney(data.totalOre, locale)}</dd>
            </div>
          </dl>
          <OfferSaving lines={data.groups.flatMap((g) => g.lines)} />
          {data.orderable ? (
            <Button asChild size="lg" block>
              <Link href={href('/checkout')}>{t('customer.cart.checkout')}</Link>
            </Button>
          ) : (
            <Button size="lg" block disabled>
              {t('customer.cart.checkout')}
            </Button>
          )}
          {!data.orderable ? <BlockingReasons groups={data.groups} /> : null}
          {data.expiresAt ? (
            <p className="text-caption text-ink-500">{t('customer.cart.expires', { date: `${formatDateTime(data.expiresAt, locale)}` })}</p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

/** Why checkout is disabled: each restaurant's blocking issues, e.g. "Pizzeria: mangler 40,00 kr.". */
function BlockingReasons({ groups }: { groups: CartGroup[] }) {
  const t = useT();
  const issueText = useIssueText();
  const blocked = groups.map((g) => ({ ...g, issues: g.issues.filter((i) => i.blocking) })).filter((g) => !g.orderable && g.issues.length > 0);
  if (blocked.length === 0) return <p className="text-caption text-ink-600">{t('customer.checkout.invalid')}</p>;
  return (
    <div role="status" className="flex flex-col gap-1.5 rounded-md bg-warning-tint p-3 text-caption text-ink-800">
      <p className="font-semibold text-ink-900">{t('customer.cart.blockedTitle')}</p>
      <ul className="flex flex-col gap-1">
        {blocked.flatMap((g) =>
          g.issues.map((issue, i) => (
            <li key={`${g.restaurant.id}-${issue.code}-${i}`} className="flex gap-1.5">
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning-ink" />
              <span>
                {groups.length > 1 ? <span className="font-semibold">{g.restaurant.name}: </span> : null}
                {issueText(issue)}
              </span>
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

/** F39: an open group order without food yet, so the host can still share the link or end it from the cart. */
function WaitingGroup({ group }: { group: HostGroup }) {
  const href = useHref();
  const restaurant = useGroupOrder(group.token).data?.restaurant;
  if (!restaurant) return null;
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface p-4 shadow-e1">
      <h2 className="text-body-lg font-bold text-ink-900">
        {restaurant.slug ? (
          <Link href={href(`/r/${restaurant.slug}`)} className="hover:underline">
            {restaurant.name}
          </Link>
        ) : (
          restaurant.name
        )}
      </h2>
      <GroupOrderButton restaurantId={group.restaurantId} name={restaurant.name ?? ''} size="sm" />
    </section>
  );
}

function GroupCard({ group }: { group: CartGroup }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const prefs = useSetPrefs();
  const removeRestaurant = useRemoveRestaurant();
  const issueText = useIssueText();
  const name = group.restaurant.name ?? '';
  const restaurantId = group.restaurant.id;
  const fail = (error: unknown) => toast.error({ title: customerErrorMessage(t, error) });
  const showMinBar = group.fulfilment === 'delivery' && !!group.minOrderOre;
  const issues = group.issues.filter((i) => !(showMinBar && i.code === 'BELOW_MIN_ORDER'));

  return (
    <section aria-labelledby={`group-${restaurantId}`} className="rounded-lg border border-border-subtle bg-surface shadow-e1">
      <header className="flex flex-wrap items-center gap-3 border-b border-border-subtle p-4">
        <span className="size-10 shrink-0 overflow-hidden rounded-md bg-surface-sunken">
          <RestaurantLogo logo={group.restaurant.logo} name={name} />
        </span>
        <div className="min-w-40 flex-1">
          <h2 id={`group-${restaurantId}`} className="text-body-lg font-bold text-ink-900">
            {group.restaurant.slug ? (
              <Link href={href(`/r/${group.restaurant.slug}`)} className="hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}
          </h2>
          {group.etaMin !== null && group.etaMax !== null ? (
            <p className="text-caption text-ink-600">
              {group.scheduledFor
                ? t('customer.order.scheduledFor', { time: `${formatDateTime(group.scheduledFor, locale)}` })
                : formatEtaRange(group.etaMin, group.etaMax)}
            </p>
          ) : null}
        </div>
        <div role="radiogroup" aria-label={t('customer.mode.label')} className="inline-flex rounded-full bg-surface-sunken p-1">
          {(['delivery', 'pickup'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={group.fulfilment === value}
              disabled={prefs.isPending}
              onClick={() =>
                group.fulfilment !== value && prefs.mutate({ restaurantId, fulfilment: value, scheduledFor: null, note: group.note }, { onError: fail })
              }
              className={cn(
                'h-8 rounded-full px-3 text-caption font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
                group.fulfilment === value ? 'bg-surface text-ink-900 shadow-e1' : 'text-ink-600 hover:text-ink-900',
              )}
            >
              {t(`customer.mode.${value}`)}
            </button>
          ))}
        </div>
        <IconButton
          label={t('customer.cart.removeRestaurant', { name })}
          onClick={() => removeRestaurant.mutate(restaurantId, { onError: fail })}
          disabled={removeRestaurant.isPending}
        >
          <Trash2 />
        </IconButton>
      </header>

      {issues.length ? (
        <ul className="flex flex-col gap-1 border-b border-border-subtle px-4 py-3">
          {issues.map((issue, i) => (
            <li
              key={`${issue.code}-${issue.lineId ?? i}`}
              className={cn('flex items-start gap-2 text-caption', issue.blocking ? 'text-danger-ink' : 'text-warning-ink')}
            >
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              {issueText(issue)}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="px-4">
        <CartLines group={group} />
      </div>

      <dl className="tnum flex flex-col gap-1 border-t border-border-subtle p-4 text-body text-ink-800">
        <div className="flex justify-between">
          <dt>{t('customer.cart.subtotal')}</dt>
          <dd>{formatMoney(group.subtotalOre, locale)}</dd>
        </div>
        {group.fulfilment === 'delivery' ? (
          <div className="flex justify-between">
            <dt>{t('customer.cart.deliveryFee')}</dt>
            <dd>{formatMoney(group.deliveryFeeOre, locale)}</dd>
          </div>
        ) : null}
        {showMinBar ? <MinOrderBar subtotal={group.subtotalOre} min={group.minOrderOre!} /> : null}
      </dl>
      <div className="border-t border-border-subtle p-4">
        <GroupOrderButton restaurantId={restaurantId} name={name} size="sm" />
      </div>
    </section>
  );
}

function MinOrderBar({ subtotal, min }: { subtotal: number; min: number }) {
  const t = useT();
  const locale = useLocale();
  if (subtotal >= min) return null;
  const pct = Math.min(100, Math.round((subtotal / min) * 100));
  return (
    <div className="mt-2 flex flex-col gap-1">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={min / 100}
        aria-valuenow={subtotal / 100}
        aria-label={t('customer.card.minOrder', { amount: formatMoney(min, locale) })}
        className="h-2 overflow-hidden rounded-full bg-surface-sunken"
      >
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-caption font-semibold text-warning-ink">
        {t('customer.cart.minOrderMissing', { amount: formatMoney(min - subtotal, locale) })} ·{' '}
        {t('customer.card.minOrder', { amount: formatMoney(min, locale) })}
      </p>
    </div>
  );
}
