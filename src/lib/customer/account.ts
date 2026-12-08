'use client';

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import type { Mode } from './location';

type Json<P extends keyof paths, M extends 'get' | 'post' = 'get'> = paths[P][M] extends {
  responses: { 200: { content: { 'application/json': infer T } } };
}
  ? T
  : paths[P][M] extends { responses: { 201: { content: { 'application/json': infer T } } } }
    ? T
    : never;

// ---- Search (C06) ------------------------------------------------------------------------------

export type SearchResult = Json<'/api/v1/search'>;
export type SearchHit = SearchResult['items'][number];
export type SearchSort = 'relevance' | 'price_asc' | 'price_desc';

export function useSearch(at: { lat: number; lng: number; postcode?: string } | null | undefined, mode: Mode, q: string, sort: SearchSort) {
  return useQuery({
    queryKey: ['search', at?.lat, at?.lng, mode, q, sort],
    enabled: !!at && q.trim().length >= 2,
    queryFn: async () =>
      (
        await api.GET('/api/v1/search', {
          params: { query: { lat: at!.lat, lng: at!.lng, postcode: at!.postcode, mode, q: q.trim(), sort } },
        })
      ).data as SearchResult,
    placeholderData: keepPreviousData,
  });
}

// ---- Favourites (C13) --------------------------------------------------------------------------

export type Favorite = Schemas['Favorites']['items'][number];
const FAVORITES_KEY = ['favorites'] as const;

export function useFavorites(enabled = true) {
  return useQuery({
    queryKey: FAVORITES_KEY,
    enabled,
    queryFn: async () => (await api.GET('/api/v1/me/favorites')).data!.items,
    staleTime: 60_000,
  });
}

export function useToggleFavorite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ restaurantId, on }: { restaurantId: string; on: boolean }) => {
      if (on) return (await api.POST('/api/v1/me/favorites', { body: { restaurantId } })).data!.items;
      await api.DELETE('/api/v1/me/favorites/{restaurantId}', { params: { path: { restaurantId } } });
      return (queryClient.getQueryData<Favorite[]>(FAVORITES_KEY) ?? []).filter((f) => f.restaurantId !== restaurantId);
    },
    onSuccess: (items) => queryClient.setQueryData(FAVORITES_KEY, items),
  });
}

// ---- Saved addresses (C15) ---------------------------------------------------------------------

export type SavedAddress = Schemas['SavedAddress'];
const ADDRESSES_KEY = ['saved-addresses'] as const;
export type AddressPatch = NonNullable<paths['/api/v1/me/addresses/{addressId}']['patch']['requestBody']>['content']['application/json'];

export function useSavedAddresses(enabled = true) {
  return useQuery({
    queryKey: ADDRESSES_KEY,
    enabled,
    queryFn: async () => (await api.GET('/api/v1/me/addresses')).data!.items as SavedAddress[],
  });
}

export function useAddressMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ADDRESSES_KEY });
  const create = useMutation({
    mutationFn: async (body: {
      providerId: string;
      label?: string | null;
      floor?: string | null;
      door?: string | null;
      instructions?: string | null;
      isDefault?: boolean;
    }) => (await api.POST('/api/v1/me/addresses', { body })).data as SavedAddress,
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: async ({ id, ...body }: AddressPatch & { id: string }) =>
      (await api.PATCH('/api/v1/me/addresses/{addressId}', { params: { path: { addressId: id } }, body })).data,
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      await api.DELETE('/api/v1/me/addresses/{addressId}', { params: { path: { addressId: id } } });
    },
    onSuccess: refresh,
  });
  return { create, update, remove };
}

// ---- Notifications (C16) -----------------------------------------------------------------------

export type InAppNotification = Schemas['InAppNotification'];
export const NOTIFICATIONS_KEY = ['notifications'] as const;

/** `poll`: ms between refetches, for the shell's bell (no socket event announces a new message). */
export function useNotifications(enabled = true, poll?: number) {
  return useInfiniteQuery({
    queryKey: NOTIFICATIONS_KEY,
    enabled,
    refetchInterval: poll ?? false,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => (await api.GET('/api/v1/me/notifications', { params: { query: { cursor: pageParam } } })).data!,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { ids: string[] } | { all: true }) => {
      await api.POST('/api/v1/me/notifications/read', { body });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
}

// ---- Consents, exports, deletion (C17) ---------------------------------------------------------

/** The consent text version the toggles refer to; bump it when the wording on /privacy changes. */
export const CONSENT_VERSION = '2026-12';
export type Consents = Schemas['Consents']['items'];
const CONSENTS_KEY = ['consents'] as const;

export function useConsents(enabled = true) {
  return useQuery({
    queryKey: CONSENTS_KEY,
    enabled,
    queryFn: async () => (await api.GET('/api/v1/me/consents')).data!.items,
  });
}

export function useSetConsents() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { analytics?: boolean; marketing?: boolean }) =>
      (await api.PUT('/api/v1/me/consents', { body: { ...body, version: CONSENT_VERSION } })).data!.items,
    onSuccess: (items) => queryClient.setQueryData(CONSENTS_KEY, items),
  });
}

export type DataExport = Schemas['DataExport'];
export const EXPORTS_KEY = ['exports'] as const;

export function useExports(enabled = true) {
  return useQuery({
    queryKey: EXPORTS_KEY,
    enabled,
    queryFn: async () => (await api.GET('/api/v1/me/exports')).data!.items as DataExport[],
    // An export builds in the background; check again while one is pending.
    refetchInterval: (query) => (query.state.data?.some((e) => e.status === 'pending') ? 5_000 : false),
  });
}

export async function startExport(password: string) {
  return (await api.POST('/api/v1/me/exports', { body: { password } })).data as DataExport;
}

export async function deleteAccount(password: string) {
  await api.DELETE('/api/v1/me', { body: { password } });
}

// ---- Reviews (C12) -----------------------------------------------------------------------------

export type MyReview = Schemas['MyReview'];

export function useMyReviews(enabled = true) {
  return useQuery({
    queryKey: ['my-reviews'],
    enabled,
    queryFn: async () => (await api.GET('/api/v1/me/reviews')).data!.items as MyReview[],
  });
}

export async function submitReview(orderId: string, rating: number, comment: string) {
  return (
    await api.POST('/api/v1/orders/{orderId}/review', {
      params: { path: { orderId } },
      body: { rating, comment: comment.trim() || undefined },
    })
  ).data as MyReview;
}

export async function editReview(id: string, rating: number, comment: string) {
  return (await api.PATCH('/api/v1/reviews/{id}', { params: { path: { id } }, body: { rating, comment: comment.trim() || null } })).data as unknown as MyReview;
}

export async function logoutAll() {
  await api.POST('/api/v1/auth/logout-all');
}
