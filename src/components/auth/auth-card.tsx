import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Centred auth card (AU01 §3). The page title is the card's h1. */
export function AuthCard({
  title,
  subtitle,
  icon,
  children,
  footer,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('w-full max-w-md', className)}>
      <div className="rounded-xl border border-border-subtle bg-surface p-6 shadow-e2 sm:p-8">
        {icon ? (
          <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-brand-100 text-brand-800 [&_svg]:size-6">
            {icon}
          </span>
        ) : null}
        <h1 className="text-h2 font-bold text-ink-900">{title}</h1>
        {subtitle ? <p className="mt-1 text-body text-ink-600">{subtitle}</p> : null}
        {children ? <div className="mt-6">{children}</div> : null}
      </div>
      {footer ? <div className="mt-5 text-center text-body text-ink-600">{footer}</div> : null}
    </div>
  );
}
