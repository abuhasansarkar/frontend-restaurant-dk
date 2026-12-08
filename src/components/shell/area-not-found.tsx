import Link from 'next/link';
import { SearchX } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { localizePath } from '@/i18n/config';
import { getLocale, getT } from '@/i18n/server';

/**
 * Unknown page inside a signed-in area (C19 inside the shell): the sidebar stays, so the way on is one click.
 * `home` is the area's start page, e.g. `/admin` or `/merchant/{rid}`.
 */
export async function AreaNotFound({ home }: { home: string }) {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  return (
    <section className="flex flex-col items-center px-6 py-16 text-center" aria-labelledby="area-not-found">
      <span className="flex size-14 items-center justify-center rounded-full bg-brand-100 text-brand-800">
        <SearchX aria-hidden className="size-7" />
      </span>
      <p className="mt-5 text-caption font-semibold tracking-wide text-brand-800">404</p>
      <h1 id="area-not-found" className="mt-1 text-h2 font-bold text-ink-900">
        {t('system.notFoundTitle')}
      </h1>
      <p className="mt-2 max-w-md text-body text-ink-600">{t('system.areaNotFoundBody')}</p>
      <Link href={localizePath(locale, home)} className={buttonVariants({ className: 'mt-6' })}>
        {t('system.areaHome')}
      </Link>
    </section>
  );
}
