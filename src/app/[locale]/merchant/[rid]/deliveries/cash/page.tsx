import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { CashPage } from '@/components/merchant/cash';

/** D10 — driver cash reconciliation (the open shift is in `?shift=`). */
export default function CashRoute() {
  return (
    <AreaGate>
      <Permitted permission="cash.reconcile">
        <Suspense>
          <CashPage />
        </Suspense>
      </Permitted>
    </AreaGate>
  );
}
