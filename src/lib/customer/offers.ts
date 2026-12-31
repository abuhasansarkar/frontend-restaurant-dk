import { TIME_ZONE, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translate';
import { formatDate, formatMoney, formatTime } from '@/lib/format';
import type { MenuItem } from './menu';

/*
 * Timed offers (F42) as customers see them. The API's prices already are what the food costs now;
 * ⚖️ a before price, and so a saving, is shown only when the API sends one.
 */

/** `YYYY-MM-DD HH:mm`, Copenhagen time. */
const wallClock = (at: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, dateStyle: 'short', timeStyle: 'short' }).format(at);
const isMidnight = (iso: string) => wallClock(new Date(iso)).endsWith(' 00:00');

/** "Slutter kl. 17.00" · "Slutter ved midnat" · "Til og med 8. jan. 2027". An end at 00:00 is the end of the day before. */
export function offerEndText(t: Translate, locale: Locale, endsAt: string, now = new Date()): string {
  const end = new Date(endsAt);
  if (isMidnight(endsAt)) {
    const last = new Date(end.getTime() - 60_000);
    return wallClock(last).slice(0, 10) === wallClock(now).slice(0, 10)
      ? t('customer.offer.endsMidnight')
      : t('customer.offer.lastDay', { date: formatDate(last, locale) });
  }
  const time = formatTime(end, locale);
  // The night's last hours, 22–02, still read as "ends 02.00".
  return t('customer.offer.ends', { when: end.getTime() - now.getTime() < 20 * 3_600_000 ? time : `${formatDate(end, locale)} ${time}` });
}

/** "Tilbud i dag kl. 14.00–17.00: 79,20 kr.", for an offer that starts later today. */
export function upcomingOfferText(t: Translate, locale: Locale, o: NonNullable<MenuItem['upcomingOffer']>): string {
  const from = formatTime(o.startsAt, locale);
  const price = formatMoney(o.priceOre, locale);
  if (isMidnight(o.endsAt)) return t('customer.offer.todayFrom', { from, price });
  return t('customer.offer.today', { from, until: formatTime(o.endsAt, locale).replace('kl. ', ''), price });
}

type PricedLine = { qty: number; lineTotalOre: number; offer: { beforeUnitPriceOre: number | null } | null };

/** What the line cost before the offer; null when no before price may be shown. */
export function beforeTotalOre(line: PricedLine): number | null {
  const before = line.offer?.beforeUnitPriceOre;
  return before && before * line.qty > line.lineTotalOre ? before * line.qty : null;
}

/** Saved by offers on these lines; lines without a before price do not count. */
export const savedOre = (lines: PricedLine[]) => lines.reduce((sum, l) => sum + (beforeTotalOre(l) ?? l.lineTotalOre) - l.lineTotalOre, 0);

/** Browsers' longest timer. */
const MAX_TIMER = 2 ** 31 - 1;

/** `refetchInterval` that fires just after `at`; every 15 s while the server still says a moment that has passed. */
export function refetchAt(at: string | null | undefined, now?: number): number | false {
  if (!at) return false;
  // The clock is read only when there is a moment to wait for: pages are prerendered, without data.
  const ms = Date.parse(at) - (now ?? Date.now());
  return ms > 0 ? Math.min(ms + 1000, MAX_TIMER) : 15_000;
}

/** Data fetched at `fetchedAt` is good for `ms`, but never past the next price change. */
export const freshFor = (ms: number, changesAt: string | null | undefined, fetchedAt: number) =>
  changesAt ? Math.max(0, Math.min(ms, Date.parse(changesAt) - fetchedAt)) : ms;
