'use client';

import { createContext, useContext } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { useCartWrite, type AddToCartBody, type Cart } from './cart';

/** F39: a group order, for the host (part of their cart) and for people with the link. */

export type GroupOrder = Schemas['GroupOrder'];
export type GroupLine = GroupOrder['lines'][number];
export type HostGroup = Cart['groupOrders'][number];

export const GROUP_NAME_MAX = 40;
/** How often a running group order is fetched again (no live event: people have no account). */
export const GROUP_POLL_MS = 8_000;

// ---- Host ----------------------------------------------------------------------------------------

export const groupOf = (cart: Cart | undefined, restaurantId: string) => cart?.groupOrders.find((g) => g.restaurantId === restaurantId);

export const groupPath = (token: string) => `/group/${token}`;

export function useStartGroup() {
  return useCartWrite(
    async ({ restaurantId, hostName }: { restaurantId: string; hostName: string }) =>
      (await api.POST('/api/v1/cart/restaurants/{restaurantId}/group', { params: { path: { restaurantId } }, body: { hostName } })).data as Cart,
  );
}

export function useSetGroupStatus() {
  return useCartWrite(
    async ({ restaurantId, status }: { restaurantId: string; status: 'open' | 'locked' }) =>
      (await api.PATCH('/api/v1/cart/restaurants/{restaurantId}/group', { params: { path: { restaurantId } }, body: { status } })).data as Cart,
  );
}

export function useEndGroup() {
  return useCartWrite(
    async (restaurantId: string) => (await api.DELETE('/api/v1/cart/restaurants/{restaurantId}/group', { params: { path: { restaurantId } } })).data as Cart,
  );
}

export function useRemoveParticipant() {
  return useCartWrite(
    async ({ restaurantId, participantId }: { restaurantId: string; participantId: string }) =>
      (
        await api.DELETE('/api/v1/cart/restaurants/{restaurantId}/group/participants/{participantId}', {
          params: { path: { restaurantId, participantId } },
        })
      ).data as Cart,
  );
}

// ---- People with the link ------------------------------------------------------------------------

/** Set around the menu on the group page: "add" then goes to the shared list, not to your own cart. */
export const GroupTokenContext = createContext<string | null>(null);

/** The person's own key; it stays in this browser. */
const storageKey = (token: string) => `rdk.group.${token}`;
export const groupKey = {
  get(token: string): string | undefined {
    try {
      return window.localStorage.getItem(storageKey(token)) ?? undefined;
    } catch {
      return memory.get(token);
    }
  },
  set(token: string, key: string) {
    memory.set(token, key);
    try {
      window.localStorage.setItem(storageKey(token), key);
    } catch {
      // Private mode: the key lives as long as this page.
    }
  },
};
const memory = new Map<string, string>();

const headers = (token: string) => ({ 'x-group-key': groupKey.get(token) ?? '' });
export const groupQueryKey = (token: string) => ['group-order', token] as const;

export function useGroupOrder(token: string) {
  return useQuery({
    queryKey: groupQueryKey(token),
    queryFn: async () => {
      const key = groupKey.get(token);
      return (await api.GET('/api/v1/group-orders/{token}', { params: { path: { token }, header: key ? { 'x-group-key': key } : {} } })).data as GroupOrder;
    },
    refetchInterval: (query) => (query.state.status === 'error' ? false : GROUP_POLL_MS),
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
}

function useGroupWrite<V>(token: string, write: (vars: V) => Promise<GroupOrder>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: (group) => queryClient.setQueryData(groupQueryKey(token), group),
    // Closed, ordered or removed meanwhile: show how it stands now.
    onError: () => void queryClient.invalidateQueries({ queryKey: groupQueryKey(token) }),
  });
}

export function useJoinGroup(token: string) {
  return useGroupWrite(token, async (name: string) => {
    const { data } = await api.POST('/api/v1/group-orders/{token}/join', { params: { path: { token } }, body: { name } });
    const { key, ...group } = data as GroupOrder & { key: string };
    groupKey.set(token, key);
    return group;
  });
}

export function useAddToGroup(token: string) {
  return useGroupWrite(
    token,
    async (body: AddToCartBody) =>
      (await api.POST('/api/v1/group-orders/{token}/items', { params: { path: { token }, header: headers(token) }, body })).data as GroupOrder,
  );
}

export function useUpdateGroupLine(token: string) {
  return useGroupWrite(
    token,
    async ({ lineId, qty }: { lineId: string; qty: number }) =>
      (await api.PATCH('/api/v1/group-orders/{token}/items/{lineId}', { params: { path: { token, lineId }, header: headers(token) }, body: { qty } }))
        .data as GroupOrder,
  );
}

export function useRemoveGroupLine(token: string) {
  return useGroupWrite(
    token,
    async (lineId: string) =>
      (await api.DELETE('/api/v1/group-orders/{token}/items/{lineId}', { params: { path: { token, lineId }, header: headers(token) } })).data as GroupOrder,
  );
}

export const useGroupToken = () => useContext(GroupTokenContext);
