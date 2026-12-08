import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { CheckoutDetailPage } from '@/components/admin/operations';

/** AD06 — one checkout with its timeline. */
export default function CheckoutdetailRoute() {
  return (
    <AreaGate>
      <Suspense>
        <CheckoutDetailPage />
      </Suspense>
    </AreaGate>
  );
}
