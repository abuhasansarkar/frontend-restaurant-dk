import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { ComplaintDetailPage } from '@/components/admin/operations';

/** AD08 — one complaint. */
export default function ComplaintdetailRoute() {
  return (
    <AreaGate>
      <Suspense>
        <ComplaintDetailPage />
      </Suspense>
    </AreaGate>
  );
}
