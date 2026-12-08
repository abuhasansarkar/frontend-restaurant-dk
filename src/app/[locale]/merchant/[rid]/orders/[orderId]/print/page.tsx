import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { PrintPage } from '@/components/merchant/print';

/** P05 — kitchen ticket or customer slip, 80 mm. */
export default function PrintRoute() {
  return (
    <AreaGate>
      <Permitted permission="order.read">
        <Suspense>
          <PrintPage />
        </Suspense>
      </Permitted>
    </AreaGate>
  );
}
