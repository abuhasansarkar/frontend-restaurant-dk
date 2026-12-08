'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useMerchant } from '@/components/shell/merchant-area';
import { cn } from '@/lib/cn';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useT } from '@/i18n/client';

type Permission = Parameters<ReturnType<typeof useMerchant>['can']>[0];
export type LinkTab = { slug: string; label: MessageKey; permission: Permission };

/** Sub-pages of one area as tabs under the page header (`root` is relative to `/merchant/[rid]`). */
export function LinkTabs({ root, pages, label }: { root: string; pages: readonly LinkTab[]; label: string }) {
  const t = useT();
  const href = useHref();
  const pathname = usePathname();
  const { rid, can } = useMerchant();
  const base = `/merchant/${rid}${root}`;
  return (
    <nav aria-label={label} className="-mx-1 overflow-x-auto border-b border-border-subtle [scrollbar-width:none]">
      <ul className="flex min-w-max gap-1 px-1">
        {pages
          .filter((p) => can(p.permission))
          .map((p) => {
            const current = pathname.endsWith(`${root}${p.slug}`);
            return (
              <li key={p.slug}>
                <Link
                  href={href(base + p.slug)}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    '-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-body font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
                    current ? 'border-brand-700 text-ink-900' : 'border-transparent text-ink-600 hover:text-ink-900',
                  )}
                >
                  {t(p.label)}
                </Link>
              </li>
            );
          })}
      </ul>
    </nav>
  );
}
