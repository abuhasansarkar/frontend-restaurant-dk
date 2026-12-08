'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api/client';
import { endSupportMode } from '@/lib/api/support-session';
import { useHref } from '@/i18n/client';
import { clearDeviceOnLogout } from '@/lib/pwa';
import { SESSION_KEY } from './session';

/** Logs out (stopping push on this browser first), drops every cached query, and goes to the given sign-in page. */
export function useLogout(loginPath = '/login') {
  const queryClient = useQueryClient();
  const router = useRouter();
  const href = useHref();
  return async () => {
    // While still signed in: the subscription can only be deleted with the session.
    await clearDeviceOnLogout();
    try {
      await api.POST('/api/v1/auth/logout');
    } catch {
      // The session may already be gone; logging out locally is still right.
    }
    endSupportMode();
    queryClient.setQueryData(SESSION_KEY, null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
    router.replace(href(loginPath));
  };
}
