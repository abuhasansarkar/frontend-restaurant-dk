import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatEtaRange, formatMoney, formatPhone, formatRating, formatRelative, formatTime, maskPhone } from './format';

/** Intl inserts non-breaking spaces in some locales; compare with plain spaces. */
const plain = (s: string) => s.replace(/[  ]/g, ' ');

describe('format (01 §11)', () => {
  it('formats øre as money', () => {
    expect(plain(formatMoney(8900, 'da'))).toBe('89,00 kr.');
    expect(plain(formatMoney(248650, 'da'))).toBe('2.486,50 kr.');
    expect(formatMoney(8900, 'en')).toBe('DKK 89.00');
    expect(formatMoney(-1250, 'en')).toBe('−DKK 12.50');
  });

  it('formats times in Copenhagen time, winter and summer', () => {
    expect(formatTime('2026-12-08T20:30:00Z', 'da')).toBe('kl. 21.30');
    expect(formatTime('2026-07-01T20:30:00Z', 'da')).toBe('kl. 22.30');
    expect(formatTime('2026-12-08T20:30:00Z', 'en')).toBe('21:30');
  });

  it('formats dates', () => {
    expect(plain(formatDate('2026-12-06T12:00:00Z', 'da'))).toBe('6. dec. 2026');
    expect(plain(formatDate('2026-12-06T12:00:00Z', 'en'))).toBe('6 Dec 2026');
    expect(plain(formatDateTime('2026-12-06T20:30:00Z', 'da'))).toBe('6. dec. 2026, kl. 21.30');
  });

  it('formats relative times against a given clock', () => {
    const now = new Date('2026-12-08T12:00:00Z');
    expect(formatRelative('2026-12-08T11:56:00Z', 'en', now)).toBe('4 min ago');
    expect(formatRelative('2026-12-08T11:59:50Z', 'en', now)).toBe('now');
  });

  it('formats Danish phone numbers and masks them', () => {
    expect(formatPhone('+4512345678')).toBe('+45 12 34 56 78');
    expect(formatPhone('12345678')).toBe('+45 12 34 56 78');
    expect(formatPhone('+46701234567')).toBe('+46701234567');
    expect(maskPhone('+4512345678')).toBe('+45 •• •• •• 78');
  });

  it('formats ETA ranges and ratings', () => {
    expect(formatEtaRange(25, 35)).toBe('25–35 min');
    expect(formatEtaRange(30, 30)).toBe('30 min');
    expect(formatRating(4.66, 'da')).toBe('4,7');
    expect(formatRating(4, 'en')).toBe('4.0');
  });
});
