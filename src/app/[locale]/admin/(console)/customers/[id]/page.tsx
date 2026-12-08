import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { CustomerDetailPage } from '@/components/admin/operations';

/** AD07 — one customer. */
export default function CustomerdetailRoute() {
  return (
    <AreaGate>
      <Suspense>
        <CustomerDetailPage />
      </Suspense>
    </AreaGate>
  );
}
