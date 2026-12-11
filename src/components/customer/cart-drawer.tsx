'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, useState } from 'react';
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
 * Reading the pathname needs a Suspense boundary (cacheComponents); until it resolves, the sheet button shows.
 */
export function CartDrawerButton({ className }: { className?: string }) {
  return (
    <Suspense fallback={<CartSheetButton className={className} />}>
      <CartButtonForPath className={className} />
    </Suspense>
  );
}

function useCartLabel() {
  const t = useT();
  const count = cartItemCount(useCart().data);
  return { count, label: count ? `${t('nav.cart')}: ${t('customer.cart.itemCount', { count })}` : t('nav.cart') };
}

function CartIcon({ count }: { count: number }) {
  return (
    <>
      <ShoppingBag aria-hidden className="size-5" />
      {count ? (
        // Keyed by the count, so the badge bumps each time it changes.
        <span
          key={count}
          aria-hidden
          className="absolute right-1 top-1 flex min-w-5 animate-bump items-center justify-center rounded-full bg-brand-700 px-1 text-[0.6875rem] font-bold leading-5 text-white"
        >
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </>
  );
}

/** Reads the pathname, so it only renders inside the Suspense boundary above. */
function CartButtonForPath({ className }: { className?: string }) {
  const href = useHref();
  const pathname = usePathname();
  const { count, label } = useCartLabel();
  if (pathname === href('/cart') || pathname.startsWith(href('/checkout'))) {
    return (
      <Link href={href('/cart')} className={cn(className, 'relative')} aria-label={label}>
        <CartIcon count={count} />
      </Link>
    );
  }
  return <CartSheetButton className={className} />;
}

function CartSheetButton({ className }: { className?: string }) {
  const { count, label } = useCartLabel();
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className={cn(className, 'relative')} aria-label={label}>
        <CartIcon count={count} />
      </SheetTrigger>
      <CartDrawerContent open={open} />
    </Sheet>
  );
}

function CartDrawerContent({ open }: { open: boolean }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const cart = useCart();
  const issueText = useIssueText();
  const location = useLocationState();
  // Like the cart page: the header's address becomes the cart's delivery address (while the cart is looked at).
  const syncing = useSyncCartAddress(open ? cart.data : undefined, location?.address);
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
        <div className="flex animate-rise-in flex-col items-center gap-2 px-4 py-12 text-center [animation-delay:120ms]">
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
          {data.groups.map((group, i) => (
            <section
              key={group.restaurant.id}
              aria-labelledby={`drawer-${group.restaurant.id}`}
              className="animate-rise-in"
              style={{ animationDelay: `${120 + i * 70}ms` }}
            >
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
