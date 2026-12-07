'use client';

import { useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/field';
import type { FaqGroup } from '@/content/legal';
import { useT } from '@/i18n/client';

/** Help page FAQ: a filter box over grouped `<details>` accordions. */
export function FaqList({ groups }: { groups: FaqGroup[] }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const q = query.trim().toLocaleLowerCase('da');
  const visible = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !q || `${i.q} ${i.a}`.toLocaleLowerCase('da').includes(q)) }))
    .filter((g) => g.items.length);

  return (
    <div className="flex flex-col gap-6">
      <label className="relative block max-w-md">
        <span className="sr-only">{t('customer.legal.faqSearch')}</span>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-500" />
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('customer.legal.faqSearch')} className="pl-10" />
      </label>
      {visible.length === 0 ? (
        <p role="status" className="text-body text-ink-600">
          {t('customer.legal.noFaq')}
        </p>
      ) : (
        visible.map((g) => (
          <section key={g.heading} aria-label={g.heading} className="flex flex-col gap-2">
            <h2 className="text-h2 font-bold text-ink-900">{g.heading}</h2>
            {g.items.map((item) => (
              <details key={item.q} className="group rounded-md border border-border-subtle bg-surface" open={!!q}>
                <summary className="cursor-pointer px-4 py-3 text-body font-semibold text-ink-900 focus-visible:outline-2 focus-visible:outline-brand-600">
                  {item.q}
                </summary>
                <p className="border-t border-border-subtle px-4 py-3 text-body text-ink-800">{item.a}</p>
              </details>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
