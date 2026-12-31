'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { paths } from '@/lib/api/schema';
import { freshFor, refetchAt } from './offers';

type Json<P extends keyof paths> = paths[P]['get'] extends { responses: { 200: { content: { 'application/json': infer T } } } } ? T : never;

export type PublicRestaurant = Json<'/api/v1/restaurants/{slug}'>;
export type PublicMenu = Json<'/api/v1/restaurants/{slug}/menu'>;
export type MenuCategory = PublicMenu['categories'][number];
export type MenuItem = MenuCategory['items'][number];
export type ReviewPage = Json<'/api/v1/restaurants/{slug}/reviews'>;

const noRetryOn404 = (count: number, error: Error) => !(error instanceof ApiError && error.status === 404) && count < 2;

/** Restaurant profile, status and (with a location) delivery eligibility (C04). */
export function useRestaurant(slug: string, at: { lat: number; lng: number } | null | undefined) {
  return useQuery({
    queryKey: ['restaurant', slug, at?.lat, at?.lng],
    queryFn: async () =>
      (
        await api.GET('/api/v1/restaurants/{slug}', {
          params: { path: { slug }, query: at ? { lat: at.lat, lng: at.lng } : {} },
        })
      ).data as PublicRestaurant,
    retry: noRetryOn404,
    staleTime: 60_000,
  });
}

/** The public menu: only items available now, with declared allergens. */
/** Prices follow the clock (F42), so the menu is read again the moment one changes. */
export function useMenu(slug: string) {
  return useQuery({
    queryKey: ['menu', slug],
    queryFn: async () => (await api.GET('/api/v1/restaurants/{slug}/menu', { params: { path: { slug } } })).data as PublicMenu,
    retry: noRetryOn404,
    staleTime: (query) => freshFor(60_000, query.state.data?.nextPriceChangeAt, query.state.dataUpdatedAt),
    refetchInterval: (query) => refetchAt(query.state.data?.nextPriceChangeAt),
  });
}

export function useReviews(slug: string, limit = 3) {
  return useInfiniteQuery({
    queryKey: ['reviews', slug, limit],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      (
        await api.GET('/api/v1/restaurants/{slug}/reviews', {
          params: { path: { slug }, query: { limit, cursor: pageParam } },
        })
      ).data as ReviewPage,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: noRetryOn404,
  });
}

/** The price shown on a menu row: the default variant, or "from" the cheapest, with that one's before price (F42). */
export function displayPrice(item: MenuItem): { ore: number; from: boolean; beforeOre?: number } {
  const cheapest = item.variants.reduce<MenuItem['variants'][number] | undefined>((a, v) => (a && a.priceOre <= v.priceOre ? a : v), undefined);
  const shown = cheapest ?? item;
  return { ore: shown.priceOre, from: item.variants.length > 1, ...(shown.beforePriceOre ? { beforeOre: shown.beforePriceOre } : {}) };
}
