import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { FailPage } from '@/components/driver/finish';

/** D05 — delivery failed. */
export default function FailRoute() {
  return (
    <AreaGate>
      <Suspense>
        <FailPage />
      </Suspense>
    </AreaGate>
  );
}
