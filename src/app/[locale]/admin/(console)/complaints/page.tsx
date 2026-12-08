import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { ComplaintsRoute } from '@/components/admin/operations';

/** AD08 — complaints. */
export default function ComplaintsListRoute() {
  return (
    <AreaGate>
      <Suspense>
        <ComplaintsRoute />
      </Suspense>
    </AreaGate>
  );
}
