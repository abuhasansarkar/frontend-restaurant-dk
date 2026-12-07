'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useLocale, useT } from '@/i18n/client';
import { formatNumber } from '@/lib/format';

/** Page numbers to show: first, last, current ±1, with gaps as null. */
export function pageWindow(page: number, pageCount: number): Array<number | null> {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const pages = new Set([1, pageCount, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  const result: Array<number | null> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1]! > 1) result.push(null);
    result.push(p);
  });
  return result;
}

/** Range shown in the "Viser 11–20 af 42" summary. */
export function pageRange(page: number, pageSize: number, total: number) {
  if (total === 0) return { from: 0, to: 0 };
  const from = (page - 1) * pageSize + 1;
  return { from, to: Math.min(page * pageSize, total) };
}

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  className?: string;
}

/** Pagination (02 §2.10). The summary and the page count come from the same numbers. */
export function Pagination({ page, pageSize, total, onPageChange, className }: PaginationProps) {
  const t = useT();
  const locale = useLocale();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const { from, to } = pageRange(page, pageSize, total);
  const btn =
    'inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-md px-2 text-body font-medium text-ink-800 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-40';

  return (
    <nav aria-label={t('common.pagination', { from, to, total })} className={cn('flex flex-wrap items-center justify-between gap-3', className)}>
      <p className="tnum text-caption text-ink-600">
        {t('common.pagination', {
          from: formatNumber(from, locale),
          to: formatNumber(to, locale),
          total: formatNumber(total, locale),
        })}
      </p>
      <ul className="flex items-center gap-1">
        <li>
          <button type="button" className={btn} disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
            <ChevronLeft aria-hidden className="size-4" />
            <span className="sr-only sm:not-sr-only">{t('common.previous')}</span>
          </button>
        </li>
        {pageWindow(page, pageCount).map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} aria-hidden className="hidden px-1 text-ink-500 sm:block">
              …
            </li>
          ) : (
            <li key={p} className={p === page ? undefined : 'hidden sm:block'}>
              <button
                type="button"
                className={cn(btn, 'tnum', p === page && 'bg-brand-700 text-white hover:bg-brand-700')}
                aria-current={p === page ? 'page' : undefined}
                aria-label={t('common.page', { page: p })}
                onClick={() => onPageChange(p)}
              >
                {p}
              </button>
            </li>
          ),
        )}
        <li>
          <button type="button" className={btn} disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
            <span className="sr-only sm:not-sr-only">{t('common.next')}</span>
            <ChevronRight aria-hidden className="size-4" />
          </button>
        </li>
      </ul>
    </nav>
  );
}
