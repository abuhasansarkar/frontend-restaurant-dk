import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { AdminMenuImportRoute } from '@/components/admin/partners';

/** AD13 — menu import for a restaurant. */
export default function AdminmenuimportRoute() {
  return (
    <AreaGate>
      <Suspense>
        <AdminMenuImportRoute />
      </Suspense>
    </AreaGate>
  );
}
