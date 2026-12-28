'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { DropdownMenu } from 'radix-ui';
import { Check, ChevronDown, Store } from 'lucide-react';
import { workplaces, type Session, type Workplace } from '@/lib/auth/session';
import { cn } from '@/lib/cn';
import { useHref, useT } from '@/i18n/client';

export interface WorkplaceIdentity {
  /** The restaurant's name (the platform's name for admins). */
  name: string;
  /** The viewer's role there, already translated. */
  role: string;
  /** Replaces the shop icon, e.g. for the platform team. */
  icon?: ReactNode;
}

/**
 * Who you are and where you work, in every staff shell's top bar: restaurant first, role below.
 * With more than one workplace it is also the switch between them.
 */
export function WorkplaceBadge({
  name,
  role,
  icon,
  places = [],
  isCurrent,
  tone = 'light',
}: WorkplaceIdentity & {
  /** All the viewer's workplaces; the switch shows when at least one is not the current one. */
  places?: Workplace[];
  isCurrent?: (place: Workplace) => boolean;
  tone?: 'light' | 'dark';
}) {
  const t = useT();
  const href = useHref();
  const dark = tone === 'dark';
  const canSwitch = places.some((p) => !isCurrent?.(p));

  const identity = (
    <>
      <span
        aria-hidden
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-md [&_svg]:size-5',
          dark ? 'bg-kds-surface text-kds-accent' : 'bg-brand-100 text-brand-900',
        )}
      >
        {icon ?? <Store />}
      </span>
      <span className="min-w-0 text-left">
        <span className="sr-only">{t('shell.workplace.label')}: </span>
        <span title={name} className={cn('line-clamp-2 text-body leading-tight font-bold', dark ? 'text-kds-text' : 'text-ink-900')}>
          {name}
        </span>
        <span className={cn('block truncate text-[0.75rem] leading-tight', dark ? 'text-kds-muted' : 'text-ink-600')}>{role}</span>
      </span>
    </>
  );

  if (!canSwitch) {
    return (
      <p data-testid="workplace" className="flex min-w-0 items-center gap-2.5">
        {identity}
      </p>
    );
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        data-testid="workplace"
        className={cn(
          'flex min-h-11 max-w-full min-w-0 items-center gap-2.5 rounded-md pr-2 focus-visible:outline-2',
          dark ? 'hover:bg-kds-surface focus-visible:outline-kds-accent' : 'hover:bg-surface-sunken focus-visible:outline-brand-600',
        )}
      >
        {identity}
        <ChevronDown aria-hidden className={cn('size-4 shrink-0', dark ? 'text-kds-muted' : 'text-ink-500')} />
        <span className="sr-only"> ({t('shell.workplace.switch')})</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          className="z-50 max-h-[min(28rem,var(--radix-dropdown-menu-content-available-height))] w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-lg border border-border-subtle bg-surface p-1.5 shadow-e2"
        >
          <DropdownMenu.Label className="px-2.5 py-2 text-caption font-semibold text-ink-600">{t('shell.workplace.yours')}</DropdownMenu.Label>
          {places.map((p) => {
            const current = isCurrent?.(p) ?? false;
            return (
              <DropdownMenu.Item key={`${p.id}:${p.role}`} asChild>
                <Link
                  href={href(p.href)}
                  aria-current={current ? 'true' : undefined}
                  className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-body text-ink-800 outline-none data-[highlighted]:bg-surface-sunken"
                >
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate', current && 'font-semibold text-ink-900')}>{p.name}</span>
                    <span className="block text-[0.75rem] text-ink-600">{t(`role.${p.role}`)}</span>
                  </span>
                  {current ? <Check aria-hidden className="size-4 shrink-0 text-brand-800" /> : null}
                </Link>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** The driver's identity: every restaurant they drive for, and the switch to other jobs they have. */
export function DriverWorkplace({ session }: { session: Session }) {
  const t = useT();
  const places = workplaces(session);
  const driving = places.filter((p) => p.role === 'driver');
  return (
    <WorkplaceBadge
      name={driving.map((p) => p.name).join(', ')}
      role={t('role.driver')}
      // The driver app shows all driver jobs at once, so only other jobs are worth switching to.
      places={places.length > driving.length ? places : []}
      isCurrent={(p) => p.role === 'driver'}
    />
  );
}
