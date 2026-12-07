'use client';

import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { RequireSession } from '@/components/auth/require-session';
import { staffRestaurants } from '@/lib/auth/session';

const KITCHEN_ROLES = ['owner', 'manager', 'cashier', 'kitchen'] as const;

/** Kitchen display gate: a paired device or kitchen staff of the restaurant in the URL. */
export function KitchenArea({ children }: { children: ReactNode }) {
  const { rid } = useParams<{ rid: string }>();
  return (
    <RequireSession
      tone="dark"
      loginPath="/device/pair"
      allow={(s) =>
        staffRestaurants(s).some((r) => r.id === rid && r.roles.some((role) => (KITCHEN_ROLES as readonly string[]).includes(role)))
      }
    >
      {children}
    </RequireSession>
  );
}
