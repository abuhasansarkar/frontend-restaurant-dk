import { useId } from 'react';
import type { Locale } from '@/i18n/config';
import { cn } from '@/lib/cn';

/**
 * The flag of a language: Dannebrog for Danish, the Union Jack for English. Drawn, because Windows
 * shows flag emoji as the letters "DK" and "GB". Decorative: always put the language's name next to it.
 */
export function Flag({ locale, className }: { locale: Locale; className?: string }) {
  const clip = useId();
  return (
    <svg
      aria-hidden
      focusable="false"
      data-flag={locale}
      viewBox={locale === 'da' ? '0 0 37 28' : '0 0 60 45'}
      className={cn('h-4 w-[1.32rem] shrink-0 rounded-[3px] ring-1 ring-black/15', className)}
      preserveAspectRatio="xMidYMid slice"
    >
      {locale === 'da' ? (
        <>
          <path fill="#c8102e" d="M0 0h37v28H0z" />
          <path fill="#fff" d="M12 0h4v28h-4zM0 12h37v4H0z" />
        </>
      ) : (
        <>
          <clipPath id={clip}>
            <path d="M30 22.5h30V45zv22.5H0zH0V0zV0h30z" />
          </clipPath>
          <path fill="#012169" d="M0 0h60v45H0z" />
          <path stroke="#fff" strokeWidth="9" d="m0 0 60 45M60 0 0 45" />
          <path stroke="#c8102e" strokeWidth="6" clipPath={`url(#${clip})`} d="m0 0 60 45M60 0 0 45" />
          <path stroke="#fff" strokeWidth="15" d="M30 0v45M0 22.5h60" />
          <path stroke="#c8102e" strokeWidth="9" d="M30 0v45M0 22.5h60" />
        </>
      )}
    </svg>
  );
}
