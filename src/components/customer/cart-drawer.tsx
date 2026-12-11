'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetTrigger } from '@/components/ui/dialog';
import { cartItemCount, useCart, useSyncCartAddress, type CartGroup } from '@/lib/customer/cart';
import { useLocationState } from '@/lib/customer/location';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';
import { CartLines } from './cart-rail';
import { useIssueText } from './cart-view';

/**
 * The header's cart button: opens the cart as a side sheet (lines per restaurant, subtotal, the way
 * to checkout, the full cart page and back to shopping). On the cart and checkout pages it stays a link.
 */
export function CartDrawerButton({ className }: { className?: string }) {
  const t = useT();
  const href = useHref();
  const pathname = usePathname();
  const cart = useCart();
  const count = cartItemCount(cart.data);
  const [open, setOpen] = useState(false);
  const label = count ? `${t('nav.cart')}: ${t('customer.cart.itemCount', { count })}` : t('nav.cart');

  const icon = (
    <>
      <ShoppingBag aria-hidden className="size-5" />
      {count ? (
        <span
          aria-hidden
          className="absolute right-1 top-1 flex min-w-5 items-center justify-center rounded-full bg-brand-700 px-1 text-[0.6875rem] font-bold leading-5 text-white"
        >
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </>
  );

  if (pathname === href('/cart') || pathname.startsWith(href('/checkout'))) {
    return (
      <Link href={href('/cart')} className={cn(className, 'relative')} aria-label={label}>
        {icon}
      </Link>
    );
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className={cn(className, 'relative')} aria-label={label}>
        {icon}
      </SheetTrigger>
      {/* Mounted only while open, so the address sync below runs when the cart is looked at. */}
      {open ? <CartDrawerContent /> : null}
    </Sheet>
  );
}

function CartDrawerContent() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const cart = useCart();
  const issueText = useIssueText();
  const location = useLocationState();
  // Like the cart page: the header's address becomes the cart's delivery address.
  const syncing = useSyncCartAddress(cart.data, location?.address);
  const data = cart.data;
  const count = cartItemCount(data);
  // While the address is being set, "choose an address" would only flash.
  const issuesOf = (group: CartGroup) => group.issues.filter((issue) => !(syncing.isPending && issue.code === 'ADDRESS_REQUIRED'));

  const continueShopping = (
    <SheetClose asChild>
      <Link
        href={href('/')}
        className="inline-flex h-11 items-center justify-center rounded-md px-3 text-body font-semibold text-brand-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
      >
        {t('customer.cart.continueShopping')}
      </Link>
    </SheetClose>
  );

  return (
    <SheetContent
      title={count ? `${t('customer.cart.title')} · ${t('customer.cart.itemCount', { count })}` : t('customer.cart.title')}
      footer={
        data && count ? (
          <div className="flex w-full flex-col gap-2">
            <p className="tnum flex justify-between text-body-lg font-bold text-ink-900">
              <span>{t('customer.cart.subtotal')}</span>
              <span>{formatMoney(data.subtotalOre, locale)}</span>
            </p>
            {data.orderable ? (
              <SheetClose asChild>
                <Button asChild block size="lg">
                  <Link href={href('/checkout')}>{t('customer.cart.checkout')}</Link>
                </Button>
              </SheetClose>
            ) : null}
            <SheetClose asChild>
              <Button asChild block size="lg" variant={data.orderable ? 'outline' : 'primary'}>
                <Link href={href('/cart')}>{t('customer.cart.viewFull')}</Link>
              </Button>
            </SheetClose>
            {continueShopping}
          </div>
        ) : undefined
      }
    >
      {cart.isPending ? (
        <p className="py-10 text-center text-caption text-ink-600">{t('common.loading')}</p>
      ) : !data || !count ? (
        <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
          <ShoppingBag aria-hidden className="size-10 text-ink-500" />
          <p className="text-body-lg font-semibold text-ink-900">{t('customer.cart.emptyTitle')}</p>
          <p className="text-caption text-ink-600">{t('customer.cart.emptyBody')}</p>
          <SheetClose asChild>
            <Button asChild className="mt-3">
              <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
            </Button>
          </SheetClose>
          {continueShopping}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {data.groups.map((group) => (
            <section key={group.restaurant.id} aria-labelledby={`drawer-${group.restaurant.id}`}>
              <div className="flex items-baseline justify-between gap-3 border-b border-border-subtle pb-2">
                <h3 id={`drawer-${group.restaurant.id}`} className="min-w-0 truncate text-body-lg font-bold text-ink-900">
                  <SheetClose asChild>
                    <Link
                      href={href(`/r/${group.restaurant.slug}`)}
                      className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
                    >
                      {group.restaurant.name}
                    </Link>
                  </SheetClose>
                </h3>
                <span className="tnum shrink-0 text-caption font-semibold text-ink-700">{formatMoney(group.subtotalOre, locale)}</span>
              </div>
              <CartLines group={group} compact />
              {issuesOf(group).length ? (
                <ul className="mt-1 flex flex-col gap-1">
                  {issuesOf(group).map((issue, i) => (
                    <li key={`${issue.code}-${i}`} className="text-caption text-warning-ink">
                      {issueText(issue)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
      )}
    </SheetContent>
  );
}
