'use client';

import { useState } from 'react';
import { ChevronDown, MapPin } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { locationActions, useLocationState, type Mode, type SelectedAddress } from '@/lib/customer/location';
import { useT } from '@/i18n/client';
import { AddressSearch } from './address-search';

/** Header address button: shows the current street or postcode, opens the address dialog (C01). `exact`: for delivery, so a whole postcode is not enough. */
export function AddressPill({ className, exact }: { className?: string; exact?: boolean }) {
  const t = useT();
  const location = useLocationState();
  const [open, setOpen] = useState(false);
  if (location === undefined) return <Skeleton className={cn('h-10 w-44', className)} />;
  const address = exact && !location.address?.providerId ? null : location.address;
  const label = address?.text.split(',')[0] ?? t('customer.address.choose');
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={address ? `${t('customer.address.change')}: ${address.text}` : undefined}
        className={cn(
          'inline-flex h-10 max-w-56 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 text-caption font-semibold text-ink-900 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600',
          className,
        )}
      >
        <MapPin aria-hidden className="size-4 shrink-0 text-brand-700" />
        <span className="truncate">{label}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-500" />
      </button>
      <AddressDialog open={open} onOpenChange={setOpen} exact={exact} />
    </>
  );
}

export function AddressDialog({ open, onOpenChange, exact }: { open: boolean; onOpenChange: (open: boolean) => void; exact?: boolean }) {
  const t = useT();
  const onSelect = (address: SelectedAddress) => {
    locationActions.setAddress(address);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t('customer.address.title')} description={exact ? t('customer.address.exactHint') : undefined} className="overflow-visible">
        {exact ? <AddressSearch autoFocus onSelect={onSelect} /> : <AddressSearch autoFocus allowArea onSelect={onSelect} />}
      </DialogContent>
    </Dialog>
  );
}

/** Delivery / pickup segmented control (02 ModeToggle). */
export function ModeToggle({ className, size = 'md' }: { className?: string; size?: 'sm' | 'md' }) {
  const t = useT();
  const location = useLocationState();
  const mode = location?.mode ?? 'delivery';
  const options: Mode[] = ['delivery', 'pickup'];
  return (
    <div role="radiogroup" aria-label={t('customer.mode.label')} className={cn('inline-flex rounded-full bg-surface-sunken p-1', className)}>
      {options.map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={mode === value}
          onClick={() => locationActions.setMode(value)}
          className={cn(
            'rounded-full font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-brand-600',
            size === 'sm' ? 'h-8 px-3 text-caption' : 'h-9 px-4 text-caption',
            mode === value ? 'bg-surface text-ink-900 shadow-e1' : 'text-ink-600 hover:text-ink-900',
          )}
        >
          {t(`customer.mode.${value}`)}
        </button>
      ))}
    </div>
  );
}
