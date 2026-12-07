'use client';

import type { ReactNode } from 'react';
import { AreaFrame, useSessionArea } from '@/components/auth/area-gate';
import { staffRestaurants } from '@/lib/auth/session';
import { DriverShell } from './driver-shell';

/** Driver PWA: a driver role in at least one restaurant. Pages use `AreaGate`. */
export function DriverArea({ children }: { children: ReactNode }) {
  const { state } = useSessionArea((s) => staffRestaurants(s).some((r) => r.roles.includes('driver')));
  return (
    <AreaFrame state={state} loginPath="/delivery/login" shell={(page) => <DriverShell>{page}</DriverShell>}>
      {children}
    </AreaFrame>
  );
}
