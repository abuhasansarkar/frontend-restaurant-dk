'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';

export type NotificationPreferences = Schemas['NotificationPreferences'];

const key = ['me', 'notification-preferences'] as const;

/** The signed-in user's alert choices (M20), the same on every device. */
export function useNotificationPreferences() {
  return useQuery({ queryKey: key, queryFn: async () => (await api.GET('/api/v1/me/notification-preferences')).data! });
}

/** Saves one change at a time, optimistically; rolls back if the server refuses. */
export function useSetNotificationPreference() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<NotificationPreferences>) => (await api.PUT('/api/v1/me/notification-preferences', { body: patch })).data!,
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<NotificationPreferences>(key);
      if (before) queryClient.setQueryData(key, { ...before, ...patch });
      return { before };
    },
    onError: (_err, _patch, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
    },
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
}
