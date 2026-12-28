'use client';

import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n/client';

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Called when the last box is filled (auto-submit, AU03 §6). */
  onComplete?: (value: string) => void;
  length?: number;
  /** `alphanumeric` for device pairing codes (upper-cased). */
  mode?: 'numeric' | 'alphanumeric';
  invalid?: boolean;
  disabled?: boolean;
  /** id of the visible label element. */
  labelledBy?: string;
  describedBy?: string;
  size?: 'md' | 'xl';
  tone?: 'light' | 'dark';
  autoFocus?: boolean;
}

/**
 * One-time code boxes. A single code is spread across the boxes; typing, paste, backspace and
 * arrow keys behave as one field. The first box carries `autocomplete="one-time-code"` so SMS
 * and password-manager autofill work.
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  length = 6,
  mode = 'numeric',
  invalid,
  disabled,
  labelledBy,
  describedBy,
  size = 'md',
  tone = 'light',
  autoFocus,
}: OtpInputProps) {
  const t = useT();
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const allowed = mode === 'numeric' ? /[0-9]/g : /[A-Za-z0-9]/g;
  const clean = (raw: string) => (raw.match(allowed) ?? []).join('').toUpperCase();

  // True while we move the focus ourselves: `value` is then still the one from before the keystroke,
  // so the "first empty box" rule in onFocus would send the focus back and lose every second digit.
  const moving = useRef(false);
  const focus = (i: number) => {
    moving.current = true;
    refs.current[Math.max(0, Math.min(length - 1, i))]?.focus();
    moving.current = false;
  };

  function setFrom(index: number, raw: string) {
    const chars = clean(raw);
    if (!chars) return;
    const next = (value.slice(0, index) + chars).slice(0, length);
    onChange(next);
    focus(next.length);
    if (next.length === length) onComplete?.(next);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>, i: number) {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (value[i]) onChange(value.slice(0, i));
      else if (i > 0) {
        onChange(value.slice(0, i - 1));
        focus(i - 1);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focus(i - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focus(i + 1);
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>, i: number) {
    e.preventDefault();
    setFrom(Math.min(i, value.length), e.clipboardData.getData('text'));
  }

  return (
    <div role="group" aria-labelledby={labelledBy} aria-describedby={describedBy} className="flex gap-2">
      {Array.from({ length }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={value[i] ?? ''}
          onChange={(e) => {
            const raw = e.target.value;
            // Typing into a filled box appends to its old character; keep only the new input.
            const typed = value[i] && raw.length > 1 && raw.startsWith(value[i]!) ? raw.slice(1) : raw;
            setFrom(Math.min(i, value.length), typed);
          }}
          onKeyDown={(e) => onKeyDown(e, i)}
          onPaste={(e) => onPaste(e, i)}
          onFocus={(e) => {
            // Always type into the first empty box.
            if (!moving.current && i > value.length) focus(value.length);
            else e.target.select();
          }}
          inputMode={mode === 'numeric' ? 'numeric' : 'text'}
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoCapitalize="characters"
          autoFocus={autoFocus && i === 0}
          maxLength={length}
          disabled={disabled}
          aria-label={t('auth.digit', { n: i + 1, total: length })}
          aria-invalid={invalid || undefined}
          className={cn(
            'tnum rounded-md border text-center font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 disabled:opacity-50',
            size === 'xl' ? 'h-14 w-9 text-h3 sm:h-16 sm:w-12 sm:text-h2 md:w-14' : 'h-12 w-10 text-h3 sm:w-12',
            tone === 'dark'
              ? 'border-white/25 bg-kds-surface text-kds-text focus-visible:outline-kds-accent'
              : 'border-border-strong bg-surface text-ink-900 focus-visible:border-brand-600 focus-visible:outline-brand-600',
            invalid && 'border-danger',
          )}
        />
      ))}
    </div>
  );
}
