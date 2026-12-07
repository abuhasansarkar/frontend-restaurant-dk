'use client';

import type { ReactNode } from 'react';
import { PermissionState } from '@/components/ui/states';
import { useMerchant } from '@/components/shell/merchant-area';

/** Shows the page only with `permission` in this restaurant (the API checks it again). */
export function Permitted({ permission, children, fallback }: { permission: string; children: ReactNode; fallback?: ReactNode }) {
  const { can } = useMerchant();
  if (can(permission)) return <>{children}</>;
  return <>{fallback ?? <PermissionState />}</>;
}
