'use client';

import Link from 'next/link';
import { Suspense } from 'react';
import { Languages } from 'lucide-react';
import { cn } from '@/lib/cn';
import { localizePath, type Locale } from '@/i18n/config';
import { useLocale, useT } from '@/i18n/client';
import { usePublicPath } from '@/i18n/use-public-path';

function Switch({ className, tone }: { className?: string; tone: 'light' | 'dark' }) {
  const t = useT();
  const locale = useLocale();
  const path = usePublicPath();
  const other: Locale = locale === 'da' ? 'en' : 'da';
  return (
    <Link
      href={localizePath(other, path)}
      hrefLang={other}
      lang={other}
      prefetch={false}
      className={cn(
        'inline-flex h-10 items-center gap-1.5 rounded-md px-2.5 text-caption font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
        tone === 'dark' ? 'text-kds-text hover:bg-kds-surface' : 'text-ink-800 hover:bg-surface-sunken',
        className,
      )}
    >
      <Languages aria-hidden className="size-4" />
      <span className="sr-only">{t('common.language')}: </span>
      {other === 'da' ? t('common.danish') : t('common.english')}
    </Link>
  );
}

/** DA/EN switch that keeps the current page. */
export function LanguageSwitch({ className, tone = 'light' }: { className?: string; tone?: 'light' | 'dark' }) {
  return (
    <Suspense fallback={<span className={cn('inline-block h-10 w-20', className)} />}>
      <Switch className={className} tone={tone} />
    </Suspense>
  );
}
