'use client';

import Link from 'next/link';
import { History } from 'lucide-react';
import { recentActions, useRecentRestaurants } from '@/lib/customer/recent';
import { useHref, useT } from '@/i18n/client';

/** "Senest set": restaurants opened on this device, as logo chips. Hidden when there are none. */
export function RecentRail({ id = 'recent', excludeId }: { id?: string; excludeId?: string }) {
  const t = useT();
  const href = useHref();
  const items = useRecentRestaurants().filter((r) => r.id !== excludeId);
  if (items.length === 0) return null;

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id={`${id}-title`} className="flex items-center gap-2 text-h3 font-bold text-ink-900">
          <History aria-hidden className="size-5 text-ink-500" />
          {t('customer.recent.title')}
        </h2>
        <button
          type="button"
          onClick={recentActions.clear}
          className="rounded-md px-2 py-1 text-caption font-semibold text-brand-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
        >
          {t('customer.recent.clear')}
        </button>
      </div>
      <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&::-webkit-scrollbar]:hidden">
        {items.map((r) => (
          <li key={r.id} className="shrink-0">
            <Link
              href={href(`/r/${r.slug}`)}
              className="flex h-12 max-w-64 items-center gap-2 rounded-full border border-border-subtle bg-surface py-1 pr-4 pl-1 shadow-e1 transition-shadow hover:shadow-e2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
            >
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-50 text-body font-bold text-brand-800"
              >
                {r.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- object-store URL, already a small thumb
                  <img src={r.logo} alt="" width={40} height={40} className="size-full object-cover" loading="lazy" />
                ) : (
                  r.name.trim().charAt(0).toUpperCase()
                )}
              </span>
              <span className="truncate text-body font-semibold text-ink-900">{r.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
