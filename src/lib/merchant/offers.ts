'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import type { MenuItem } from './menu';
import { kroner, parseKroner } from './money';

export type Offer = Schemas['Offer'];
export type OfferPreview = Schemas['OfferPreview'];
type OffersPath = '/api/v1/merchant/restaurants/{restaurantId}/offers';
type OfferPath = '/api/v1/merchant/restaurants/{restaurantId}/offers/{offerId}';
export type OfferCreateBody = NonNullable<paths[OffersPath]['post']['requestBody']>['content']['application/json'];
export type OfferUpdateBody = NonNullable<paths[OfferPath]['patch']['requestBody']>['content']['application/json'];
type PreviewBody = NonNullable<paths[`${OffersPath}/preview`]['post']['requestBody']>['content']['application/json'];

/** Backend config/offers.ts and its validator. */
export const OFFER_LIMITS = { maxDays: 92, maxWindows: 3, maxItems: 500, maxPercent: 99 } as const;

export const offersKey = (rid: string) => ['merchant', rid, 'offers'] as const;
const path = (rid: string) => ({ params: { path: { restaurantId: rid } } });
const one = (rid: string, offerId: string) => ({ params: { path: { restaurantId: rid, offerId } } });

/** The status follows the clock, so the list is read again every minute. */
export function useOffers(rid: string) {
  return useQuery({
    queryKey: offersKey(rid),
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/offers', path(rid))).data!.items,
    refetchInterval: 60_000,
  });
}

/** What the offer would do; null while the form is not complete. */
export function useOfferPreview(rid: string, body: PreviewBody | null) {
  return useQuery({
    queryKey: [...offersKey(rid), 'preview', body],
    queryFn: async () => (await api.POST('/api/v1/merchant/restaurants/{restaurantId}/offers/preview', { ...path(rid), body: body! })).data!,
    enabled: body !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useOfferActions(rid: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: offersKey(rid) });
  return {
    async create(body: OfferCreateBody) {
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/offers', { ...path(rid), body });
      await refresh();
    },
    async update(offerId: string, body: OfferUpdateBody) {
      await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/offers/{offerId}', { ...one(rid, offerId), body });
      await refresh();
    },
    async setPaused(offerId: string, paused: boolean) {
      if (paused) await api.POST('/api/v1/merchant/restaurants/{restaurantId}/offers/{offerId}/pause', one(rid, offerId));
      else await api.POST('/api/v1/merchant/restaurants/{restaurantId}/offers/{offerId}/resume', one(rid, offerId));
      await refresh();
    },
    async remove(offerId: string) {
      await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/offers/{offerId}', one(rid, offerId));
      await refresh();
    },
  };
}

/* ---------- Days ---------- */

/** `YYYY-MM-DD` plus whole days. */
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Both days included. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;

/* ---------- The form ---------- */

export interface OfferWindow {
  from: string;
  until: string;
}

export interface OfferForm {
  nameDa: string;
  nameEn: string;
  itemIds: string[];
  kind: Offer['kind'];
  percent: string;
  amount: string;
  /** New-price offers: kroner per `priceKey`; an empty size keeps its normal price. */
  prices: Record<string, string>;
  startsOn: string;
  endsOn: string;
  /** ISO weekdays, 1 = Monday. */
  weekdays: number[];
  allDay: boolean;
  windows: OfferWindow[];
  combineWithCoupons: boolean;
}

export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
export const DEFAULT_WINDOW: OfferWindow = { from: '14:00', until: '17:00' };
export const priceKey = (itemId: string, variantId?: string | null) => (variantId ? `${itemId}:${variantId}` : itemId);

export const emptyOfferForm = (today: string): OfferForm => ({
  nameDa: '',
  nameEn: '',
  itemIds: [],
  kind: 'percent',
  percent: '20',
  amount: '',
  prices: {},
  startsOn: today,
  endsOn: addDays(today, 1),
  weekdays: EVERY_DAY,
  allDay: true,
  windows: [DEFAULT_WINDOW],
  combineWithCoupons: false,
});

/** A stored offer as a form. `copy`: the same offer again, as long as before, from today or later. */
export function offerToForm(o: Offer, today: string, copy: boolean): OfferForm {
  const startsOn = copy && o.startsOn < today ? today : o.startsOn;
  return {
    nameDa: o.nameDa,
    nameEn: o.nameEn ?? '',
    itemIds: [...new Set(o.items.map((i) => i.itemId))],
    kind: o.kind,
    percent: o.percent ? String(o.percent) : '',
    amount: o.amountOre ? kroner(o.amountOre) : '',
    prices: Object.fromEntries(o.items.filter((i) => i.priceOre !== null).map((i) => [priceKey(i.itemId, i.variantId), kroner(i.priceOre!)])),
    startsOn,
    endsOn: copy ? addDays(startsOn, daysBetween(o.startsOn, o.endsOn) - 1) : o.endsOn,
    weekdays: o.weekdays ?? EVERY_DAY,
    allDay: o.windows.length === 0,
    windows: o.windows.length ? o.windows : [DEFAULT_WINDOW],
    combineWithCoupons: o.combineWithCoupons,
  };
}

export type OfferProblem = 'name' | 'items' | 'tooManyItems' | 'percent' | 'amount' | 'prices' | 'dates' | 'tooLong' | 'weekdays' | 'windows';

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h! * 60 + m!;
};

/** Hours past midnight belong to the day they begin, so 22–02 also meets 00–03. */
export function windowsClash(windows: OfferWindow[]): boolean {
  const parts = windows
    .flatMap(({ from, until }) => {
      const s = minutes(from);
      const e = minutes(until);
      return e > s
        ? [[s, e]]
        : [
            [s, 1440],
            [0, e],
          ];
    })
    .sort((a, b) => a[0]! - b[0]!);
  return parts.some((p, i) => i > 0 && p[0]! < parts[i - 1]![1]!);
}

type Terms = Omit<PreviewBody, 'offerId'>;

/** The API's body for a form, and what is still missing or wrong in it. */
export function offerTerms(f: OfferForm, items: Map<string, MenuItem>): { terms: Terms; problems: OfferProblem[] } {
  const problems: OfferProblem[] = [];
  const picked = f.itemIds.map((id) => items.get(id)).filter((i): i is MenuItem => !!i);
  if (!picked.length) problems.push('items');

  const percent = /^\d{1,2}$/.test(f.percent.trim()) ? Number(f.percent) : null;
  if (f.kind === 'percent' && (percent === null || percent < 1 || percent > OFFER_LIMITS.maxPercent)) problems.push('percent');
  const amountOre = parseKroner(f.amount);
  if (f.kind === 'amount' && !amountOre) problems.push('amount');

  let rows: Terms['items'] = picked.map((i) => ({ itemId: i.id }));
  if (f.kind === 'price') {
    let bad = false;
    rows = picked.flatMap((item) => {
      const sizes: (string | null)[] = item.variants.length ? item.variants.map((v) => v.id) : [null];
      const priced = sizes.flatMap((variantId) => {
        const text = f.prices[priceKey(item.id, variantId)]?.trim();
        if (!text) return [];
        const priceOre = parseKroner(text);
        if (!priceOre) bad = true;
        return [{ itemId: item.id, variantId, priceOre }];
      });
      if (!priced.length) bad = true;
      return priced;
    });
    if (picked.length && bad) problems.push('prices');
  }
  if (rows.length > OFFER_LIMITS.maxItems) problems.push('tooManyItems');

  if (!f.startsOn || !f.endsOn || f.endsOn < f.startsOn) problems.push('dates');
  else if (daysBetween(f.startsOn, f.endsOn) > OFFER_LIMITS.maxDays) problems.push('tooLong');
  if (!f.weekdays.length) problems.push('weekdays');
  if (!f.allDay && (!f.windows.length || f.windows.some((w) => w.from === w.until) || windowsClash(f.windows))) problems.push('windows');

  return {
    problems,
    terms: {
      kind: f.kind,
      percent: f.kind === 'percent' ? percent : null,
      amountOre: f.kind === 'amount' ? amountOre : null,
      items: rows,
      startsOn: f.startsOn,
      endsOn: f.endsOn,
      weekdays: f.weekdays.length === 7 ? null : [...f.weekdays].sort((a, b) => a - b),
      windows: f.allDay ? [] : f.windows.map(({ from, until }) => ({ from, until })),
    },
  };
}

/** What may still change once an offer has begun (⚖️ its price and items are the evidence for later before prices). */
export const changeableTerms = ({ endsOn, weekdays, windows }: Terms) => ({ endsOn, weekdays, windows });
