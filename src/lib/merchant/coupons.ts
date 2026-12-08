'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';

export type Coupon = Schemas['Coupon'];
type CouponsPath = '/api/v1/merchant/restaurants/{restaurantId}/coupons';
export type CouponCreateBody = NonNullable<paths[CouponsPath]['post']['requestBody']>['content']['application/json'];
type CouponPath = '/api/v1/merchant/restaurants/{restaurantId}/coupons/{couponId}';
export type CouponUpdateBody = NonNullable<paths[CouponPath]['patch']['requestBody']>['content']['application/json'];

/** Backend config/coupons.ts. */
export const COUPON_LIMITS = {
  code: /^[A-Z0-9-]{3,32}$/,
  maxAmountOre: 100_000,
  maxMinSubtotalOre: 1_000_000,
  maxUsage: 1_000_000,
  maxPerCustomer: 100,
} as const;

export const couponsKey = (rid: string) => ['merchant', rid, 'coupons'] as const;
const path = (rid: string) => ({ params: { path: { restaurantId: rid } } });
const one = (rid: string, couponId: string) => ({ params: { path: { restaurantId: rid, couponId } } });

export function useCoupons(rid: string) {
  return useQuery({
    queryKey: couponsKey(rid),
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/coupons', path(rid))).data!.items,
  });
}

export function useCouponActions(rid: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: couponsKey(rid) });
  return {
    async create(body: CouponCreateBody) {
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/coupons', { ...path(rid), body });
      await refresh();
    },
    async update(couponId: string, body: CouponUpdateBody) {
      await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/coupons/{couponId}', { ...one(rid, couponId), body });
      await refresh();
    },
    async setActive(couponId: string, active: boolean) {
      if (active) await api.POST('/api/v1/merchant/restaurants/{restaurantId}/coupons/{couponId}/activate', one(rid, couponId));
      else await api.POST('/api/v1/merchant/restaurants/{restaurantId}/coupons/{couponId}/deactivate', one(rid, couponId));
      await refresh();
    },
    async remove(couponId: string) {
      await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/coupons/{couponId}', one(rid, couponId));
      await refresh();
    },
  };
}

/** Money off the food subtotal, as the backend computes it: percent half up, capped, never above the subtotal. */
export function couponDiscountOre(
  c: { type: 'fixed' | 'percent'; amountOre: number | null; percent: number | null; maxDiscountOre: number | null },
  subtotalOre: number,
) {
  const raw = c.type === 'fixed' ? (c.amountOre ?? 0) : Math.floor((subtotalOre * (c.percent ?? 0) * 2 + 100) / 200);
  const capped = c.maxDiscountOre !== null ? Math.min(raw, c.maxDiscountOre) : raw;
  return Math.max(0, Math.min(capped, subtotalOre));
}
