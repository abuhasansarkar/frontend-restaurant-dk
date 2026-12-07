'use client';

import type { ReactNode } from 'react';
import { RequireSession } from '@/components/auth/require-session';
import { staffRestaurants } from '@/lib/auth/session';

/** Driver PWA gate: a driver role in at least one restaurant. */
export function DriverArea({ children }: { children: ReactNode }) {
  return (
    <RequireSession
      loginPath="/delivery/login"
      allow={(s) => staffRestaurants(s).some((r) => r.roles.includes('driver'))}
    >
      {children}
    </RequireSession>
  );
}
