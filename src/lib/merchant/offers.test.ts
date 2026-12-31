import { describe, expect, it } from 'vitest';
import type { MenuItem } from './menu';
import { addDays, changeableTerms, daysBetween, emptyOfferForm, offerTerms, offerToForm, windowsClash, type Offer, type OfferForm } from './offers';

const TODAY = '2027-01-10';
const item = (id: string, priceOre: number, sizes: Record<string, number> = {}) =>
  ({
    id,
    nameDa: id,
    basePriceOre: priceOre,
    priceOre,
    variants: Object.entries(sizes).map(([v, ore]) => ({ id: v, nameDa: v, priceOre: ore })),
  }) as unknown as MenuItem;
const menu = new Map([item('plain', 10_000), item('sized', 8_000, { small: 8_000, large: 12_000 })].map((i) => [i.id, i]));

const form = (o: Partial<OfferForm> = {}): OfferForm => ({ ...emptyOfferForm(TODAY), nameDa: 'Happy hour', itemIds: ['plain'], ...o });
const problems = (o: Partial<OfferForm>) => offerTerms(form(o), menu).problems;

describe('offer form', () => {
  it('starts as 20 % for two days, all day', () => {
    expect(offerTerms(form(), menu)).toEqual({
      problems: [],
      terms: {
        kind: 'percent',
        percent: 20,
        amountOre: null,
        items: [{ itemId: 'plain' }],
        startsOn: '2027-01-10',
        endsOn: '2027-01-11',
        weekdays: null,
        windows: [],
      },
    });
  });

  it('sends chosen hours and weekdays', () => {
    const { terms } = offerTerms(form({ allDay: false, windows: [{ from: '14:00', until: '17:00' }], weekdays: [6, 5] }), menu);
    expect(terms).toMatchObject({ weekdays: [5, 6], windows: [{ from: '14:00', until: '17:00' }] });
  });

  it('names what is missing', () => {
    expect(problems({ itemIds: [] })).toEqual(['items']);
    expect(problems({ itemIds: ['deleted since'] })).toEqual(['items']);
    for (const percent of ['', '0', '100', '12,5']) expect(problems({ percent }), percent).toEqual(['percent']);
    for (const amount of ['', '0', 'x']) expect(problems({ kind: 'amount', amount }), amount).toEqual(['amount']);
    expect(problems({ endsOn: '2027-01-09' })).toEqual(['dates']);
    expect(problems({ endsOn: '' })).toEqual(['dates']);
    expect(problems({ endsOn: addDays(TODAY, 91) })).toEqual([]);
    expect(problems({ endsOn: addDays(TODAY, 92) })).toEqual(['tooLong']);
    expect(problems({ weekdays: [] })).toEqual(['weekdays']);
    expect(problems({ allDay: false, windows: [{ from: '14:00', until: '14:00' }] })).toEqual(['windows']);
  });

  it('new prices: one per size, an empty size keeps its price, every dish needs one', () => {
    const picked = { kind: 'price' as const, itemIds: ['plain', 'sized'] };
    expect(offerTerms(form({ ...picked, prices: { plain: '79,50', 'sized:large': '100' } }), menu)).toMatchObject({
      problems: [],
      terms: {
        percent: null,
        items: [
          { itemId: 'plain', variantId: null, priceOre: 7950 },
          { itemId: 'sized', variantId: 'large', priceOre: 10_000 },
        ],
      },
    });
    expect(problems({ ...picked, prices: { plain: '79,50' } })).toEqual(['prices']);
    expect(problems({ ...picked, prices: { plain: '0', 'sized:large': '100' } })).toEqual(['prices']);
  });
});

describe('hours of one offer', () => {
  const w = (...hours: string[]) => hours.map((h) => ({ from: h.split('-')[0]!, until: h.split('-')[1]! }));
  it('may touch but not overlap, also past midnight', () => {
    expect(windowsClash(w('11:00-14:00', '14:00-17:00'))).toBe(false);
    expect(windowsClash(w('11:00-14:00', '13:45-17:00'))).toBe(true);
    expect(windowsClash(w('22:00-02:00', '02:00-04:00'))).toBe(false);
    expect(windowsClash(w('22:00-02:00', '01:00-04:00'))).toBe(true);
    expect(windowsClash(w('18:00-24:00', '00:00-02:00'))).toBe(false);
  });
});

describe('an existing offer', () => {
  const offer = {
    nameDa: 'Frokost',
    nameEn: null,
    kind: 'price',
    percent: null,
    amountOre: null,
    items: [
      { itemId: 'sized', variantId: 'small', priceOre: 5000 },
      { itemId: 'sized', variantId: 'large', priceOre: 9950 },
    ],
    startsOn: '2027-01-01',
    endsOn: '2027-01-07',
    weekdays: [1, 2],
    windows: [{ from: '22:00', until: '02:00' }],
    combineWithCoupons: true,
  } as unknown as Offer;

  it('opens as it was stored', () => {
    const f = offerToForm(offer, TODAY, false);
    expect(f).toMatchObject({
      itemIds: ['sized'],
      prices: { 'sized:small': '50,00', 'sized:large': '99,50' },
      startsOn: '2027-01-01',
      endsOn: '2027-01-07',
      allDay: false,
      combineWithCoupons: true,
    });
    const { terms, problems: none } = offerTerms(f, menu);
    expect(none).toEqual([]);
    expect(terms).toMatchObject({ items: offer.items, weekdays: [1, 2], windows: offer.windows });
    expect(changeableTerms(terms)).toEqual({ endsOn: '2027-01-07', weekdays: [1, 2], windows: offer.windows });
  });

  it('a copy runs as long as before, from today', () => {
    expect(offerToForm(offer, TODAY, true)).toMatchObject({ startsOn: '2027-01-10', endsOn: '2027-01-16' });
    // A coming offer keeps its days.
    expect(offerToForm({ ...offer, startsOn: '2027-02-01', endsOn: '2027-02-01' }, TODAY, true)).toMatchObject({
      startsOn: '2027-02-01',
      endsOn: '2027-02-01',
    });
  });

  it('counts days across the summer-time change', () => {
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(3);
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
  });
});
