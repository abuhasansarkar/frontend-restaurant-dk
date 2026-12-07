import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { TONE_CLASSES, type StatusTone } from '@/lib/status';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: StatusTone;
  /** Small pill without an icon, e.g. counts or tags. */
  size?: 'sm' | 'md';
}

/** Plain tone badge (02 §2.4). For enum statuses use StatusChip. */
export function Badge({ tone = 'neutral', size = 'md', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap',
        size === 'sm' ? 'h-5 px-2 text-[0.75rem]' : 'h-6 px-2.5 text-caption',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
