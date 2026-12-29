'use client';

import { useAddToCart } from './cart';
import { useAddToGroup, useGroupToken } from './group-order';

/** "Add" on the menu: to the own cart, or on a group order's page to the shared list (F39). */
export function useAddToOrder() {
  const token = useGroupToken();
  const cart = useAddToCart();
  const group = useAddToGroup(token ?? '');
  return {
    add: (body: Parameters<typeof cart.mutateAsync>[0]): Promise<unknown> => (token ? group.mutateAsync(body) : cart.mutateAsync(body)),
    isPending: token ? group.isPending : cart.isPending,
  };
}
