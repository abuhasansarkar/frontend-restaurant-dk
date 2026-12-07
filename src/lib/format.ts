import { INTL_LOCALE, TIME_ZONE, type Locale } from '@/i18n/config';

/**
 * Display formatting (docs/frontend-ui-design/01 §11). Every helper passes an explicit
 * time zone, so server and browser render the same text (no hydration mismatch).
 */

type DateInput = string | number | Date;
const toDate = (value: DateInput) => (value instanceof Date ? value : new Date(value));

/** Money in øre → `89,00 kr.` (da) or `DKK 89.00` (en). */
export function formatMoney(ore: number, locale: Locale): string {
  const kroner = ore / 100;
  if (locale === 'da') {
    const number = new Intl.NumberFormat('da-DK', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(kroner);
    return `${number} kr.`;
  }
  const number = new Intl.NumberFormat('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(kroner));
  return `${kroner < 0 ? '−' : ''}DKK ${number}`;
}

/** `kl. 21.30` (da) or `21:30` (en). */
export function formatTime(value: DateInput, locale: Locale): string {
  const parts = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: TIME_ZONE,
  }).formatToParts(toDate(value));
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return locale === 'da' ? `kl. ${hour}.${minute}` : `${hour}:${minute}`;
}

/** `7. dec. 2026` (da) or `7 Dec 2026` (en). */
export function formatDate(value: DateInput, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: TIME_ZONE,
  })
    .format(toDate(value))
    .replace(/\s+/g, ' ');
}

/** Date and time together: `7. dec. 2026, kl. 21.30`. */
export function formatDateTime(value: DateInput, locale: Locale): string {
  return `${formatDate(value, locale)}, ${formatTime(value, locale)}`;
}

/**
 * `for 4 min. siden` / `4 min ago`. Pass `now` from a ticking clock on live screens;
 * call it only in client code or inside Suspense (it depends on the current time).
 */
export function formatRelative(value: DateInput, locale: Locale, now: Date = new Date()): string {
  const seconds = Math.round((toDate(value).getTime() - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  const rtf = new Intl.RelativeTimeFormat(INTL_LOCALE[locale], { numeric: 'auto', style: 'short' });
  if (abs < 45) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  return rtf.format(Math.round(seconds / 86400), 'day');
}

/** `25–35 min`. */
export function formatEtaRange(minMinutes: number, maxMinutes: number): string {
  return minMinutes === maxMinutes ? `${minMinutes} min` : `${minMinutes}–${maxMinutes} min`;
}

const digitsOnly = (phone: string) => phone.replace(/[^\d]/g, '');

/** `+4512345678` → `+45 12 34 56 78`. Non-Danish numbers are returned as given. */
export function formatPhone(phone: string): string {
  const digits = digitsOnly(phone);
  const local = digits.length === 10 && digits.startsWith('45') ? digits.slice(2) : digits;
  if (local.length !== 8) return phone;
  return `+45 ${local.match(/.{2}/g)!.join(' ')}`;
}

/** `+45 •• •• •• 78` — only the last two digits are shown. */
export function maskPhone(phone: string): string {
  const digits = digitsOnly(phone);
  return `+45 •• •• •• ${digits.slice(-2)}`;
}

/** `4,6` (da) or `4.6` (en). */
export function formatRating(value: number, locale: Locale): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}

/** `12 %` (da) or `12%` (en). `value` is a fraction: 0.12 → 12 %. */
export function formatPercent(value: number, locale: Locale, fractionDigits = 0): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: 'percent',
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/** Plain number with locale grouping: `2.486` (da) / `2,486` (en). */
export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale]).format(value);
}
