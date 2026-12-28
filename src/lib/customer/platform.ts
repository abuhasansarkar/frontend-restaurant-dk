'use client';

import { useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';

/** At most this many home banners are shown (C01). */
export const MAX_BANNERS = 5;

/** SA03: maintenance mode; while on, new checkouts answer 503 MAINTENANCE. Checked every minute. */
export function usePlatformStatus() {
  return useQuery({
    queryKey: ['platform-status'],
    queryFn: async () => (await api.GET('/api/v1/status')).data!,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });
}

/** C01: banners running now, for the address's city (the API caches them 60 s). */
export function useBanners(city: string | undefined) {
  return useQuery({
    queryKey: ['banners', city ?? null],
    queryFn: async () => (await api.GET('/api/v1/banners', { params: { query: city ? { city } : {} } })).data!.items.slice(0, MAX_BANNERS),
    staleTime: 60_000,
  });
}

export type PlatformImageSlot = Schemas['PlatformImage']['slot'];

/** The images super admins chose for fixed places (home hero, default cover …), by place. */
export function usePlatformImages() {
  return useQuery({
    queryKey: ['platform-images'],
    queryFn: async () =>
      Object.fromEntries((await api.GET('/api/v1/platform-images')).data!.items.map((i) => [i.slot, i.image])) as Partial<
        Record<PlatformImageSlot, Schemas['Image'] | null>
      >,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** C01: whether the marketplace operates at a postcode (`available: false` → not here yet). */
export function useServiceArea(postcode: string | undefined) {
  return useQuery({
    queryKey: ['service-area', postcode ?? null],
    enabled: !!postcode && /^\d{4}$/.test(postcode),
    queryFn: async () => (await api.GET('/api/v1/service-areas/check', { params: { query: { postcode: postcode! } } })).data!,
    staleTime: 60 * 60_000,
  });
}
