import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { LanguageSwitch } from '@/components/shell/language-switch';
import { localizePath } from '@/i18n/config';
import { getLocale, getT } from '@/i18n/server';
import type { MessageKey } from '@/i18n/translate';

/** Auth shell (03 §1): wordmark + language switch, centred card on the canvas. */
export async function AuthLayout({
  children,
  brandKey = 'brand.name',
  tone = 'light',
}: {
  children: ReactNode;
  brandKey?: MessageKey;
  tone?: 'light' | 'dark';
}) {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const dark = tone === 'dark';
  return (
    <div className={cn('flex min-h-dvh flex-col', dark ? 'bg-kds-bg text-kds-text' : 'bg-canvas')}>
      <header className="mx-auto flex h-16 w-full max-w-[1280px] items-center gap-2 px-4 md:px-6">
        <Link
          href={localizePath(locale, '/')}
          className="flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-brand-600"
        >
          <span aria-hidden className="flex size-9 items-center justify-center rounded-lg bg-brand-500 font-bold text-white">
            {t('brand.name').charAt(0)}
          </span>
          <span className={cn('text-body-lg font-bold', dark ? 'text-kds-text' : 'text-ink-900')}>{t(brandKey)}</span>
        </Link>
        <div className="flex-1" />
        <LanguageSwitch tone={tone} />
      </header>
      <main id="main" className="flex flex-1 items-start justify-center px-4 pt-6 pb-16 sm:items-center sm:pt-0">
        {children}
      </main>
    </div>
  );
}
