'use client';

import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { AreaFrame, useSessionArea } from '@/components/auth/area-gate';
import { staffRestaurants } from '@/lib/auth/session';

const KITCHEN_ROLES = ['owner', 'manager', 'cashier', 'kitchen'] as const;

/** Kitchen display: a paired device or kitchen staff of the restaurant in the URL. Pages use `AreaGate`. */
export function KitchenArea({ children }: { children: ReactNode }) {
  const { rid } = useParams<{ rid: string }>();
  const { state } = useSessionArea((s) =>
    staffRestaurants(s).some((r) => r.id === rid && r.roles.some((role) => (KITCHEN_ROLES as readonly string[]).includes(role))),
  );
  return (
    <AreaFrame state={state} loginPath="/device/pair" tone="dark">
      {children}
    </AreaFrame>
  );
}
