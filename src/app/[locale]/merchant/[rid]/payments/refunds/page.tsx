import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { RefundsPage } from '@/components/merchant/refunds';

/** P07 — refunds recorded in the period. */
export default function RefundsRoute() {
  return (
    <AreaGate>
      <Permitted permission="report.read">
        <Suspense>
          <RefundsPage />
        </Suspense>
      </Permitted>
    </AreaGate>
  );
}
