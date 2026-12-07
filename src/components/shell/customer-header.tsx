'use client';

import Link from 'next/link';
import { Search, ShoppingBag, User } from 'lucide-react';
import { useHref, useT } from '@/i18n/client';
import { LanguageSwitch } from './language-switch';
import { SkipLink } from './app-shell';

const iconLink =
  'inline-flex size-11 items-center justify-center rounded-md text-ink-800 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600';

/** Customer header (02 §3.4). Address pill, mode toggle and live cart count come with Phase 3. */
export function CustomerHeader() {
  const t = useT();
  const href = useHref();
  return (
    <>
      <SkipLink />
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-2 px-4 md:px-6">
          <Link href={href('/')} className="flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-brand-600">
            <span aria-hidden className="flex size-9 items-center justify-center rounded-lg bg-brand-500 font-bold text-white">
              {t('brand.name').charAt(0)}
            </span>
            <span className="text-body-lg font-bold text-ink-900">{t('brand.name')}</span>
          </Link>
          <div className="flex-1" />
          <Link href={href('/search')} className={`${iconLink} hidden md:inline-flex`} aria-label={t('nav.search')}>
            <Search aria-hidden className="size-5" />
          </Link>
          <LanguageSwitch />
          <Link href={href('/account/profile')} className={`${iconLink} hidden md:inline-flex`} aria-label={t('nav.account')}>
            <User aria-hidden className="size-5" />
          </Link>
          <Link href={href('/cart')} className={iconLink} aria-label={t('nav.cart')}>
            <ShoppingBag aria-hidden className="size-5" />
          </Link>
        </div>
      </header>
    </>
  );
}
