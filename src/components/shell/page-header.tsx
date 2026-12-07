import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface Crumb {
  label: string;
  href?: string;
}

/** Page title + breadcrumb + actions (02 §3.2). One h1 per page. */
export function PageHeader({
  title,
  description,
  breadcrumb,
  backHref,
  backLabel,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  breadcrumb?: Crumb[];
  /** Detail pages: a back arrow replaces the breadcrumb on small screens. */
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('mb-6 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        {breadcrumb?.length ? (
          <nav aria-label="Breadcrumb" className={cn('mb-1', backHref && 'hidden md:block')}>
            <ol className="flex flex-wrap items-center gap-1 text-caption text-ink-500">
              {breadcrumb.map((crumb, i) => (
                <li key={`${crumb.label}-${i}`} className="flex items-center gap-1">
                  {i > 0 ? <ChevronRight aria-hidden className="size-3.5" /> : null}
                  {crumb.href ? (
                    <Link href={crumb.href} className="hover:text-ink-900 hover:underline">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span aria-current="page">{crumb.label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <div className="flex items-center gap-2">
          {backHref ? (
            <Link
              href={backHref}
              aria-label={backLabel}
              className="-ml-2 inline-flex size-10 items-center justify-center rounded-md text-ink-800 hover:bg-surface-sunken md:hidden"
            >
              <ArrowLeft aria-hidden className="size-5" />
            </Link>
          ) : null}
          <h1 className="truncate text-h1 font-bold text-ink-900">{title}</h1>
        </div>
        {description ? <p className="mt-1 text-body text-ink-600">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
