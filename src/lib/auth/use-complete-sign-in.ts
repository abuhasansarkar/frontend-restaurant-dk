'use client';

import { useRouter } from 'next/navigation';
import { api } from '@/lib/api/client';
import { useHref } from '@/i18n/client';
import { landingPath, lastRestaurantId, safeNext, useSetSession, type LoginPortal, type Session } from './session';

/**
 * After any successful sign-in: store the session, merge a guest cart into a customer's cart
 * (best effort; a no-op without one), then go to `next` or the role's landing page.
 */
export function useCompleteSignIn() {
  const setSession = useSetSession();
  const router = useRouter();
  const href = useHref();
  return async (session: Session, next?: string | null, portal?: LoginPortal) => {
    setSession(session);
    if (!session.admin && session.user.kind === 'person') {
      try {
        await api.POST('/api/v1/cart/merge');
      } catch {
        // The cart page can still show the guest cart; never block sign-in on this.
      }
    }
    router.replace(href(landingPath(session, safeNext(next), portal, lastRestaurantId())));
  };
}
