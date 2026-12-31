'use client';

import { useEffect, useRef } from 'react';
import { replaceEqualDeep, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { useLocationState, type Mode } from './location';
import { freshFor, refetchAt } from './offers';

export type Cart = Schemas['Cart'];
export type CartGroup = Cart['groups'][number];
export type CartLine = CartGroup['lines'][number];

export const CART_KEY = ['cart'] as const;

/** When the first offer in the cart ends (F42). A scheduled order keeps the price of its own time. */
const nextOfferEnd = (cart: Cart | undefined) =>
  cart?.groups
    .filter((g) => !g.scheduledFor)
    .flatMap((g) => g.lines.map((l) => l.offer?.endsAt))
    .filter((at): at is string => !!at)
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];

/**
 * The API reports a changed price once, and the cart is fetched often. What it said stays with the
 * line while its price stays the same, so a customer cannot miss that an offer ended (F42).
 */
export function keepPriceNotices(old: Cart | undefined, next: Cart): Cart {
  const before = old?.groups.flatMap((g) => g.issues.filter((i) => i.code === 'PRICE_CHANGED')) ?? [];
  if (!before.length) return next;
  return {
    ...next,
    groups: next.groups.map((g) => {
      const kept = before.filter(
        (i) =>
          g.lines.some((l) => l.id === i.lineId && l.unitPriceOre === i.unitPriceOre) &&
          !g.issues.some((n) => n.code === 'PRICE_CHANGED' && n.lineId === i.lineId),
      );
      return kept.length ? { ...g, issues: [...g.issues, ...kept] } : g;
    }),
  };
}

/** The cart (guest or signed-in): grouped per restaurant with live prices and issues. */
export function useCart() {
  return useQuery({
    queryKey: CART_KEY,
    queryFn: async () => (await api.GET('/api/v1/cart')).data as Cart,
    structuralSharing: (old, next) => replaceEqualDeep(old, keepPriceNotices(old as Cart | undefined, next as Cart)),
    staleTime: (query) => freshFor(15_000, nextOfferEnd(query.state.data), query.state.dataUpdatedAt),
    // F39: others add food to a running group order.
    refetchInterval: (query) => (query.state.data?.groupOrders.some((g) => g.status === 'open') ? 10_000 : refetchAt(nextOfferEnd(query.state.data))),
  });
}

export function cartItemCount(cart: Cart | undefined): number {
  return cart?.groups.reduce((n, g) => n + g.lines.reduce((m, l) => m + l.qty, 0), 0) ?? 0;
}

/** Every cart write returns the whole cart; store it instead of refetching. */
export function useCartWrite<V>(write: (vars: V) => Promise<Cart>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: (cart) => queryClient.setQueryData(CART_KEY, cart),
  });
}

export type AddToCartBody = NonNullable<paths['/api/v1/cart/items']['post']['requestBody']>['content']['application/json'];

/**
 * The restaurant that just came into the cart with `body` but not with the delivery/pickup chosen in
 * the header. A restaurant that was there already keeps its own choice (made in the cart or checkout).
 */
export function restaurantToSwitch(cart: Cart, body: Pick<AddToCartBody, 'itemId' | 'comboId' | 'qty'>, mode: Mode): string | null {
  const group = cart.groups.find((g) => g.lines.some((l) => (body.comboId ? l.comboId === body.comboId : l.itemId === body.itemId)));
  const isNew = group?.lines.length === 1 && group.lines[0]!.qty === (body.qty ?? 1);
  return group && isNew && group.fulfilment !== mode ? group.restaurant.id : null;
}

export function useAddToCart() {
  const mode = useLocationState()?.mode ?? 'delivery';
  return useCartWrite(async (body: AddToCartBody) => {
    const cart = (await api.POST('/api/v1/cart/items', { body })).data as Cart;
    const restaurantId = restaurantToSwitch(cart, body, mode);
    if (!restaurantId) return cart;
    try {
      const params = { path: { restaurantId } };
      return (await api.PUT('/api/v1/cart/restaurants/{restaurantId}/prefs', { params, body: { fulfilment: mode } })).data as Cart;
    } catch {
      // The restaurant doesn't offer it. The dish is in the cart either way, which shows what applies.
      return cart;
    }
  });
}

export function useUpdateLine() {
  return useCartWrite(
    async ({ lineId, qty, note }: { lineId: string; qty?: number; note?: string | null }) =>
      (await api.PATCH('/api/v1/cart/items/{lineId}', { params: { path: { lineId } }, body: { qty, note } })).data as Cart,
  );
}

export function useRemoveLine() {
  return useCartWrite(async (lineId: string) => (await api.DELETE('/api/v1/cart/items/{lineId}', { params: { path: { lineId } } })).data as Cart);
}

export function useRemoveRestaurant() {
  return useCartWrite(
    async (restaurantId: string) => (await api.DELETE('/api/v1/cart/restaurants/{restaurantId}', { params: { path: { restaurantId } } })).data as Cart,
  );
}

export function useSetPrefs() {
  return useCartWrite(
    async ({ restaurantId, ...body }: { restaurantId: string; fulfilment: 'delivery' | 'pickup'; scheduledFor?: string | null; note?: string | null }) =>
      (await api.PUT('/api/v1/cart/restaurants/{restaurantId}/prefs', { params: { path: { restaurantId } }, body })).data as Cart,
  );
}

export function useSetCartAddress() {
  return useCartWrite(
    // null: no delivery address any more.
    async (body: { providerId: string; floor?: string | null; door?: string | null } | { addressId: string } | null) =>
      (await (body ? api.PUT('/api/v1/cart/address', { body }) : api.DELETE('/api/v1/cart/address'))).data as Cart,
  );
}

/** "Vesterbrogade 10, 1620 København V" starts with the cart address's street and house number. */
export function sameAddress(cart: Cart | undefined, text: string): boolean {
  const a = cart?.address;
  if (!a) return false;
  const [street, ...rest] = text.split(',');
  if (street?.trim().toLocaleLowerCase('da') !== (a.street + ' ' + a.houseNo).trim().toLocaleLowerCase('da')) return false;
  const postcode = rest.join(',').match(/\b\d{4}\b/)?.[0];
  return !postcode || postcode === a.postcode;
}

/**
 * Keep the cart's delivery address in step with the address chosen in the header: when the
 * cart has a delivery group and its address is missing or different, set it (once per address).
 * A whole postcode is no delivery address: the one from before is forgotten, so no order goes there.
 */
export function useSyncCartAddress(cart: Cart | undefined, address: { providerId: string | null; text: string } | null | undefined) {
  const setAddress = useSetCartAddress();
  const tried = useRef<string | null>(null);
  const needs =
    !!cart && !!address && cart.groups.some((g) => g.fulfilment === 'delivery') && (address.providerId ? !sameAddress(cart, address.text) : !!cart.address);
  useEffect(() => {
    if (!needs) {
      tried.current = null;
      return;
    }
    if (!address || tried.current === address.text) return;
    tried.current = address.text;
    setAddress.mutate(address.providerId ? { providerId: address.providerId } : null);
  }, [needs, address, setAddress]);
  return setAddress;
}
