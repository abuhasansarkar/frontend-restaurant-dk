'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { Mode } from './location';

export type RestaurantCardData = Schemas['RestaurantCard'];
export type Sort = 'recommended' | 'distance' | 'eta' | 'delivery_fee' | 'rating';

export interface ListFilters {
  cuisine?: string;
  openNow?: boolean;
  freeDelivery?: boolean;
  minRating?: number;
  sort?: Sort;
  q?: string;
}

/** Restaurants for an address and mode, paged with the API cursor (C02). */
export function useRestaurantList(
  at: { lat: number; lng: number; postcode?: string } | null | undefined,
  mode: Mode,
  filters: ListFilters,
) {
  return useInfiniteQuery({
    queryKey: ['restaurants', at?.lat, at?.lng, mode, filters],
    enabled: !!at,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      (
        await api.GET('/api/v1/restaurants', {
          params: {
            query: {
              lat: at!.lat,
              lng: at!.lng,
              postcode: at!.postcode,
              mode,
              cuisine: filters.cuisine,
              openNow: filters.openNow ? 'true' : undefined,
              freeDelivery: filters.freeDelivery ? 'true' : undefined,
              minRating: filters.minRating,
              sort: filters.sort,
              q: filters.q,
              cursor: pageParam,
            },
          },
        })
      ).data!,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useCuisines() {
  return useQuery({
    queryKey: ['cuisines'],
    queryFn: async () => (await api.GET('/api/v1/cuisines')).data!.items,
    staleTime: 60 * 60_000,
  });
}
