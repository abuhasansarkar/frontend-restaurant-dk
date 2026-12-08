import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { MerchantDetailPage } from '@/components/admin/partners';

/** AD04 — one merchant. */
export default function MerchantdetailRoute() {
  return (
    <AreaGate>
      <Suspense>
        <MerchantDetailPage />
      </Suspense>
    </AreaGate>
  );
}
