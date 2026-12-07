'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import type { paths } from '@/lib/api/schema';

type Json<P extends keyof paths> = paths[P]['get'] extends { responses: { 200: { content: { 'application/json': infer T } } } }
  ? T
  : never;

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
export function useMenu(slug: string) {
  return useQuery({
    queryKey: ['menu', slug],
    queryFn: async () => (await api.GET('/api/v1/restaurants/{slug}/menu', { params: { path: { slug } } })).data as PublicMenu,
    retry: noRetryOn404,
    staleTime: 60_000,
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

/** The price shown on a menu row: the default variant, or "from" the cheapest. */
export function displayPrice(item: MenuItem): { ore: number; from: boolean } {
  if (item.variants.length > 1) {
    const min = Math.min(...item.variants.map((v) => v.priceOre));
    return { ore: item.fromPriceOre ?? min, from: true };
  }
  return { ore: item.variants[0]?.priceOre ?? item.priceOre, from: false };
}
