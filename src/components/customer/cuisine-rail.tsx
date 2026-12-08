'use client';

import { cn } from '@/lib/cn';
import { nameOf } from '@/lib/customer/localized';
import { useCuisines } from '@/lib/customer/restaurants';
import { useLocale, useT } from '@/i18n/client';

/** Horizontal cuisine filter (C01/C02). `value` undefined = all. */
export function CuisineRail({ value, onChange }: { value?: string; onChange: (code: string | undefined) => void }) {
  const t = useT();
  const locale = useLocale();
  const cuisines = useCuisines();
  const chip = (active: boolean) =>
    cn(
      'h-10 shrink-0 rounded-full border px-4 text-caption font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-brand-600',
      active ? 'border-ink-800 bg-ink-800 text-white' : 'border-border-subtle bg-surface text-ink-800 hover:bg-surface-sunken',
    );
  return (
    <div
      role="group"
      aria-label={t('customer.home.cuisines')}
      className="-mx-4 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-4 pb-1 md:mx-0 md:px-0"
    >
      <button type="button" aria-pressed={!value} className={chip(!value)} onClick={() => onChange(undefined)}>
        {t('customer.home.allCuisines')}
      </button>
      {(cuisines.data ?? []).map((c) => (
        <button
          key={c.code}
          type="button"
          aria-pressed={value === c.code}
          className={chip(value === c.code)}
          onClick={() => onChange(value === c.code ? undefined : c.code)}
        >
          {nameOf(locale, c)}
        </button>
      ))}
    </div>
  );
}
