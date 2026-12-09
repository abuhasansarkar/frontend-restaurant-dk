'use client';

import Link from 'next/link';
import { Search, ShoppingBag, User } from 'lucide-react';
import { AddressPill, ModeToggle } from '@/components/customer/address-pill';
import { cartItemCount, useCart } from '@/lib/customer/cart';
import { cn } from '@/lib/cn';
import { useHref, useT } from '@/i18n/client';
import { LanguageSwitch } from './language-switch';
import { SkipLink } from './app-shell';

const iconLink =
  'inline-flex size-11 items-center justify-center rounded-md text-ink-800 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600';

/** Customer header (02 §3.4): logo, address pill, mode toggle, search, language, account, cart count. */
export function CustomerHeader() {
  const t = useT();
  const href = useHref();
  const cart = useCart();
  const count = cartItemCount(cart.data);
  return (
    <>
      <SkipLink />
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 items-center gap-2 px-4 md:px-6">
          <Link href={href('/')} className="flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-brand-600">
            <span aria-hidden className="flex size-9 items-center justify-center rounded-lg bg-brand-500 font-bold text-white">
              {t('brand.name').charAt(0)}
            </span>
            <span className="hidden text-body-lg font-bold whitespace-nowrap text-ink-900 min-[400px]:inline">{t('brand.name')}</span>
          </Link>
          <AddressPill className="ml-2 hidden sm:inline-flex" />
          <ModeToggle size="sm" className="hidden sm:inline-flex" />
          <div className="flex-1" />
          <Link href={href('/search')} className={cn(iconLink, 'hidden md:inline-flex')} aria-label={t('nav.search')}>
            <Search aria-hidden className="size-5" />
          </Link>
          <LanguageSwitch />
          <Link href={href('/account/profile')} className={cn(iconLink, 'hidden md:inline-flex')} aria-label={t('nav.account')}>
            <User aria-hidden className="size-5" />
          </Link>
          <Link
            href={href('/cart')}
            className={cn(iconLink, 'relative')}
            aria-label={count ? `${t('nav.cart')}: ${t('customer.cart.itemCount', { count })}` : t('nav.cart')}
          >
            <ShoppingBag aria-hidden className="size-5" />
            {count ? (
              <span
                aria-hidden
                className="absolute right-1 top-1 flex min-w-5 items-center justify-center rounded-full bg-brand-700 px-1 text-[0.6875rem] font-bold leading-5 text-white"
              >
                {count > 99 ? '99+' : count}
              </span>
            ) : null}
          </Link>
        </div>
        <div className="flex items-center gap-2 px-4 pb-2 sm:hidden">
          <AddressPill className="min-w-0 flex-1" />
          <ModeToggle size="sm" />
        </div>
      </header>
    </>
  );
}
