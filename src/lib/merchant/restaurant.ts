'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { restaurantKey } from './orders';

type RestaurantPath = '/api/v1/merchant/restaurants/{restaurantId}';
export type MerchantRestaurant = paths[RestaurantPath]['get']['responses'][200]['content']['application/json'];
export type RestaurantPatch = NonNullable<paths[RestaurantPath]['patch']['requestBody']>['content']['application/json'];
type HoursPath = '/api/v1/merchant/restaurants/{restaurantId}/opening-hours';
export type HoursInterval = paths[HoursPath]['get']['responses'][200]['content']['application/json']['intervals'][number];
type SpecialPath = '/api/v1/merchant/restaurants/{restaurantId}/special-hours';
export type SpecialDay = paths[SpecialPath]['get']['responses'][200]['content']['application/json']['items'][number];
export type SpecialDayBody = NonNullable<paths[SpecialPath]['post']['requestBody']>['content']['application/json'];
export type Cuisine = { code: string; nameDa: string; nameEn: string };

export const MAX_CUISINES = 3;
export const PREP_MINUTES = { min: 5, max: 120 } as const;

const hoursKey = (rid: string) => ['merchant', rid, 'opening-hours'] as const;
const specialKey = (rid: string) => ['merchant', rid, 'special-hours'] as const;
const path = (rid: string) => ({ params: { path: { restaurantId: rid } } });

export function useCuisines() {
  return useQuery({
    queryKey: ['cuisines'],
    queryFn: async () => ((await api.GET('/api/v1/cuisines')).data as unknown as { items: Cuisine[] }).items,
    staleTime: 60 * 60_000,
  });
}

export function useOpeningHours(rid: string) {
  return useQuery({
    queryKey: hoursKey(rid),
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/opening-hours', path(rid))).data!.intervals,
  });
}

export function useSpecialHours(rid: string) {
  return useQuery({
    queryKey: specialKey(rid),
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/special-hours', path(rid))).data!.items,
  });
}

/** Writes for M03/M04; each refreshes what it changed (and the restaurant, whose status depends on it). */
export function useRestaurantActions(rid: string) {
  const queryClient = useQueryClient();
  const refresh = (...keys: (readonly unknown[])[]) =>
    Promise.all([restaurantKey(rid), ...keys].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  return {
    async update(body: RestaurantPatch) {
      await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}', { ...path(rid), body });
      await refresh();
    },
    async setHours(intervals: HoursInterval[]) {
      await api.PUT('/api/v1/merchant/restaurants/{restaurantId}/opening-hours', { ...path(rid), body: { intervals } });
      await refresh(hoursKey(rid));
    },
    async addSpecial(body: SpecialDayBody) {
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/special-hours', { ...path(rid), body });
      await refresh(specialKey(rid));
    },
    async removeSpecial(id: string) {
      await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/special-hours/{specialHoursId}', {
        params: { path: { restaurantId: rid, specialHoursId: id } },
      });
      await refresh(specialKey(rid));
    },
    async setPrepTime(minutes: number) {
      await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/prep-time', { ...path(rid), body: { minutes } });
      await refresh();
    },
  };
}
