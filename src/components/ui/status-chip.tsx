'use client';

import { cn } from '@/lib/cn';
import { getStatus, TONE_CLASSES, type StatusDomain, type StatusTone } from '@/lib/status';
import { useT } from '@/i18n/client';
import { translateDynamic } from '@/i18n/translate';

export interface StatusChipProps {
  domain: StatusDomain;
  value: string;
  /** Override the tone (e.g. assignment `assigned` is `action` in the driver view). */
  tone?: StatusTone;
  size?: 'sm' | 'md';
  /** Pulsing dot for live screens; only shown on `action` and respects reduced motion. */
  live?: boolean;
  className?: string;
}

/**
 * The one status chip (01 §4): tone + icon + label, never colour alone.
 * Unknown values render neutral with the raw value.
 */
export function StatusChip({ domain, value, tone, size = 'md', live, className }: StatusChipProps) {
  const t = useT();
  const status = getStatus(domain, value);
  const finalTone = tone ?? status.tone;
  const Icon = status.icon;
  const label = translateDynamic(t, `status.${domain}.${value}`, value);
  if (!status.known && process.env.NODE_ENV !== 'production') {
    console.warn(`Unknown status ${domain}.${value}`);
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap',
        size === 'sm' ? 'h-6 px-2 text-[0.75rem]' : 'h-7 px-2.5 text-caption',
        TONE_CLASSES[finalTone],
        className,
      )}
    >
      {live && finalTone === 'action' ? (
        <span aria-hidden className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-75 motion-reduce:hidden" />
          <span className="relative inline-flex size-2 rounded-full bg-white" />
        </span>
      ) : (
        <Icon aria-hidden className={size === 'sm' ? 'size-3.5' : 'size-4'} />
      )}
      {label}
    </span>
  );
}
