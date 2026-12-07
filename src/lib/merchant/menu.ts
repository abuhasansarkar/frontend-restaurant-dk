'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';

type MenuPath = '/api/v1/merchant/restaurants/{restaurantId}/menu';
export type MerchantMenu = paths[MenuPath]['get']['responses'][200]['content']['application/json'];
export type MenuCategory = MerchantMenu['categories'][number];
export type MenuItem = MenuCategory['items'][number];
export type ModifierGroup = MerchantMenu['modifierGroups'][number];
export type CategoryBody = NonNullable<
  paths['/api/v1/merchant/restaurants/{restaurantId}/menu/categories']['post']['requestBody']
>['content']['application/json'];

export const menuKey = (rid: string) => ['merchant', rid, 'menu'] as const;

export function useMerchantMenu(rid: string) {
  return useQuery({
    queryKey: menuKey(rid),
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/menu', { params: { path: { restaurantId: rid } } })).data!,
  });
}

/** What a customer sees of an item, for its status chip. */
export type ItemState = 'available' | 'sold_out' | 'unavailable' | 'draft';
export function itemState(item: Pick<MenuItem, 'isAvailable' | 'soldOutUntil' | 'allergensDeclared'>): ItemState {
  if (!item.allergensDeclared) return 'draft';
  if (!item.isAvailable) return item.soldOutUntil ? 'sold_out' : 'unavailable';
  return 'available';
}

/** "fra 79,00 kr." needs the cheapest variant; items without variants use their price. */
export function priceRange(item: MenuItem): { min: number; max: number } {
  const prices = item.variants.length ? item.variants.map((v) => v.priceOre) : [item.priceOre ?? item.basePriceOre];
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

export type Availability = { isAvailable: true; soldOutUntil?: null } | { isAvailable: false; soldOutUntil: 'today' | string | null };

const path = (rid: string) => ({ restaurantId: rid });

export function useMenuActions(rid: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: menuKey(rid) });
  /** Change the cached menu at once (optimistic), then confirm with the server. */
  const patchItem = (itemId: string, patch: Partial<MenuItem>) =>
    queryClient.setQueryData<MerchantMenu>(menuKey(rid), (menu) =>
      menu ? { ...menu, categories: menu.categories.map((c) => ({ ...c, items: c.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) })) } : menu,
    );

  return {
    refresh,
    async setItemAvailability(itemId: string, availability: Availability) {
      patchItem(itemId, {
        isAvailable: availability.isAvailable,
        soldOutUntil: availability.isAvailable ? null : availability.soldOutUntil === 'today' ? new Date().toISOString() : availability.soldOutUntil,
      });
      try {
        await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/menu/items/{itemId}/availability', {
          params: { path: { ...path(rid), itemId } },
          body: availability,
        });
      } finally {
        await refresh();
      }
    },
    async setOptionAvailability(optionId: string, isAvailable: boolean) {
      try {
        await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/menu/modifier-options/{optionId}/availability', {
          params: { path: { ...path(rid), optionId } },
          body: { isAvailable },
        });
      } finally {
        await refresh();
      }
    },
    async createCategory(body: CategoryBody) {
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/menu/categories', { params: { path: path(rid) }, body });
      await refresh();
    },
    async updateCategory(categoryId: string, body: Partial<CategoryBody>) {
      await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/menu/categories/{categoryId}', { params: { path: { ...path(rid), categoryId } }, body });
      await refresh();
    },
    async deleteCategory(categoryId: string) {
      await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/menu/categories/{categoryId}', { params: { path: { ...path(rid), categoryId } } });
      await refresh();
    },
    async orderCategories(ids: string[]) {
      queryClient.setQueryData<MerchantMenu>(menuKey(rid), (menu) =>
        menu ? { ...menu, categories: ids.map((id) => menu.categories.find((c) => c.id === id)!).filter(Boolean) } : menu,
      );
      try {
        await api.PUT('/api/v1/merchant/restaurants/{restaurantId}/menu/categories/order', { params: { path: path(rid) }, body: { ids } });
      } finally {
        await refresh();
      }
    },
    async orderItems(categoryId: string, ids: string[]) {
      queryClient.setQueryData<MerchantMenu>(menuKey(rid), (menu) =>
        menu
          ? {
              ...menu,
              categories: menu.categories.map((c) =>
                c.id === categoryId ? { ...c, items: ids.map((id) => c.items.find((i) => i.id === id)!).filter(Boolean) } : c,
              ),
            }
          : menu,
      );
      try {
        await api.PUT('/api/v1/merchant/restaurants/{restaurantId}/menu/categories/{categoryId}/items/order', {
          params: { path: { ...path(rid), categoryId } },
          body: { ids },
        });
      } finally {
        await refresh();
      }
    },
  };
}

/** Move `id` one step up (-1) or down (+1) in `ids`. */
export function moved(ids: string[], id: string, step: -1 | 1): string[] | null {
  const i = ids.indexOf(id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  const next = [...ids];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
