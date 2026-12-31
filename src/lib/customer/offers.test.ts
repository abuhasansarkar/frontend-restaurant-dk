import { describe, expect, it } from 'vitest';
import da from '@/i18n/messages/da.json';
import en from '@/i18n/messages/en.json';
import { createTranslator, type Messages } from '@/i18n/translate';
import { displayPrice, type MenuItem } from './menu';
import { beforeTotalOre, freshFor, offerEndText, refetchAt, savedOre, upcomingOfferText } from './offers';

const t = createTranslator(da as Messages);
const tEn = createTranslator(en as Messages);
/** 10 Jan 2027, 15.00 in Copenhagen (winter time, UTC+1). */
const now = new Date('2027-01-10T14:00:00Z');

describe('when an offer ends', () => {
  it('today: the time; at midnight: that day, not the next one', () => {
    expect(offerEndText(t, 'da', '2027-01-10T16:00:00Z', now)).toBe('Slutter kl. 17.00');
    expect(offerEndText(tEn, 'en', '2027-01-10T16:00:00Z', now)).toBe('Ends 17:00');
    expect(offerEndText(t, 'da', '2027-01-10T23:00:00Z', now)).toBe('Slutter ved midnat');
    expect(offerEndText(t, 'da', '2027-01-08T23:00:00Z', new Date('2027-01-07T12:00:00Z'))).toBe('Til og med 8. jan. 2027');
  });

  it('past midnight the same night: only the time; days ahead: the date too', () => {
    expect(offerEndText(t, 'da', '2027-01-11T01:00:00Z', now)).toBe('Slutter kl. 02.00');
    expect(offerEndText(t, 'da', '2027-01-13T16:00:00Z', now)).toBe('Slutter 13. jan. 2027 kl. 17.00');
  });

  it('knows summer time', () => {
    expect(offerEndText(t, 'da', '2027-07-01T22:00:00Z', new Date('2027-07-01T10:00:00Z'))).toBe('Slutter ved midnat');
  });

  it('announces one later today', () => {
    const o = { id: 'o', nameDa: 'Happy hour', nameEn: null, startsAt: '2027-01-10T16:00:00Z', endsAt: '2027-01-10T19:00:00Z', priceOre: 7920 };
    expect(upcomingOfferText(t, 'da', o)).toBe('Tilbud i dag kl. 17.00–20.00: 79,20 kr.');
    expect(upcomingOfferText(tEn, 'en', { ...o, endsAt: '2027-01-10T23:00:00Z' })).toBe('Offer today from 17:00: DKK 79.20');
  });
});

describe('before prices', () => {
  const line = (qty: number, unit: number, before: number | null) => ({ qty, lineTotalOre: qty * unit, offer: { beforeUnitPriceOre: before } });
  it('count only when the API sends one above the price', () => {
    expect(beforeTotalOre(line(2, 8000, 10_000))).toBe(20_000);
    expect(beforeTotalOre(line(2, 8000, null))).toBeNull();
    expect(beforeTotalOre({ qty: 1, lineTotalOre: 8000, offer: null })).toBeNull();
    expect(savedOre([line(2, 8000, 10_000), line(1, 5000, null), { qty: 1, lineTotalOre: 9000, offer: null }])).toBe(4000);
  });

  it('belong to the size whose price is shown', () => {
    const item = (o: object) => ({ priceOre: 10_000, variants: [], ...o }) as unknown as MenuItem;
    expect(displayPrice(item({ priceOre: 8000, beforePriceOre: 10_000 }))).toEqual({ ore: 8000, from: false, beforeOre: 10_000 });
    const sizes = [
      { id: 'l', priceOre: 9000, beforePriceOre: 12_000 },
      { id: 's', priceOre: 8000 },
    ];
    expect(displayPrice(item({ beforePriceOre: 12_000, variants: sizes }))).toEqual({ ore: 8000, from: true });
  });
});

describe('fetching prices again', () => {
  it('just after the change, however far away it is', () => {
    expect(refetchAt(undefined, 0)).toBe(false);
    expect(refetchAt('2027-01-10T14:00:05Z', now.getTime())).toBe(6000);
    expect(refetchAt('2027-04-10T14:00:00Z', now.getTime())).toBe(2 ** 31 - 1);
    // The clocks differ a little: ask again soon, not in a tight loop.
    expect(refetchAt('2027-01-10T13:59:59Z', now.getTime())).toBe(15_000);
  });

  it('data is never fresh past the change', () => {
    expect(freshFor(60_000, undefined, 0)).toBe(60_000);
    expect(freshFor(60_000, '2027-01-10T14:00:05Z', now.getTime())).toBe(5000);
    expect(freshFor(60_000, '2027-01-10T14:10:00Z', now.getTime())).toBe(60_000);
    expect(freshFor(60_000, '2027-01-10T13:00:00Z', now.getTime())).toBe(0);
  });
});
