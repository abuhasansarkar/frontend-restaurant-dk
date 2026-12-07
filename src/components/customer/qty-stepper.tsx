'use client';

import { Minus, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n/client';

const btn =
  'inline-flex items-center justify-center rounded-full text-ink-900 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600 disabled:pointer-events-none disabled:opacity-40';

/**
 * − qty + (02 QuantityStepper). With `removeAtOne`, the minus button becomes a bin at 1 and
 * calls `onRemove`.
 */
export function QtyStepper({
  value,
  onChange,
  onRemove,
  min = 1,
  max = 99,
  size = 'md',
  disabled,
  label,
  className,
}: {
  value: number;
  onChange: (value: number) => void;
  onRemove?: () => void;
  min?: number;
  max?: number;
  size?: 'sm' | 'md';
  disabled?: boolean;
  /** What is being counted, for screen readers (e.g. the item name). */
  label?: string;
  className?: string;
}) {
  const t = useT();
  const dim = size === 'sm' ? 'size-8' : 'size-11';
  const icon = size === 'sm' ? 'size-4' : 'size-5';
  const removing = !!onRemove && value <= min;
  return (
    <div
      role="group"
      aria-label={label ? `${t('customer.item.quantity')}: ${label}` : t('customer.item.quantity')}
      className={cn('inline-flex items-center rounded-full border border-border-strong bg-surface', className)}
    >
      <button
        type="button"
        className={cn(btn, dim)}
        disabled={disabled || (!removing && value <= min)}
        onClick={() => (removing ? onRemove() : onChange(value - 1))}
        aria-label={removing ? t('customer.cart.remove') : t('customer.item.decrease')}
      >
        {removing ? <Trash2 aria-hidden className={icon} /> : <Minus aria-hidden className={icon} />}
      </button>
      <output aria-live="polite" className={cn('tnum min-w-7 text-center font-semibold text-ink-900', size === 'sm' ? 'text-caption' : 'text-body')}>
        {value}
      </output>
      <button
        type="button"
        className={cn(btn, dim)}
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
        aria-label={t('customer.item.increase')}
      >
        <Plus aria-hidden className={icon} />
      </button>
    </div>
  );
}
