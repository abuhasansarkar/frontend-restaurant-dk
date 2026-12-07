import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { localizePath } from '@/i18n/config';
import { getLocale, getT } from '@/i18n/server';

/** 404 inside the app (C19): shown when a page calls notFound(). */
export default async function NotFound() {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-brand-100 text-brand-800">
        <SearchX aria-hidden className="size-8" />
      </span>
      <p className="mt-6 text-caption font-semibold tracking-wide text-brand-800">404</p>
      <h1 className="mt-1 text-h1 font-bold text-ink-900">{t('system.notFoundTitle')}</h1>
      <p className="mt-2 max-w-md text-body text-ink-600">{t('system.notFoundBody')}</p>
      <Link href={localizePath(locale, '/')} className={buttonVariants({ className: 'mt-6' })}>
        {t('system.goHome')}
      </Link>
    </main>
  );
}
