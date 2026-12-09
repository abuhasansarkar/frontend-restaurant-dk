'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Inside `AuthSplit` the card sits in the split frame's form column: no own border or shadow. */
export const AuthCardBare = createContext(false);

/** Centred auth card (AU01 §3). The page title is the card's h1. */
export function AuthCard({
  title,
  subtitle,
  icon,
  badge,
  children,
  footer,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  /** Which kind of account this page is for (`PortalBadge`), above the title. */
  badge?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const bare = useContext(AuthCardBare);
  return (
    <div className={cn('w-full max-w-md', className)}>
      <div className={cn(bare ? 'py-2' : 'rounded-xl border border-border-subtle bg-surface p-6 shadow-e2 sm:p-8')}>
        {badge ? <div className="mb-4">{badge}</div> : null}
        {icon ? <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-brand-100 text-brand-800 [&_svg]:size-6">{icon}</span> : null}
        <h1 className="text-h2 font-bold text-ink-900">{title}</h1>
        {subtitle ? <p className="mt-1 text-body text-ink-600">{subtitle}</p> : null}
        {children ? <div className="mt-6">{children}</div> : null}
      </div>
      {footer ? <div className={cn('text-center text-body text-ink-600', bare ? 'mt-6 border-t border-border-subtle pt-5' : 'mt-5')}>{footer}</div> : null}
    </div>
  );
}
