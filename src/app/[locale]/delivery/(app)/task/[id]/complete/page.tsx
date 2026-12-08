import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { CompletePage } from '@/components/driver/finish';

/** D06 — payment and delivered. */
export default function CompleteRoute() {
  return (
    <AreaGate>
      <Suspense>
        <CompletePage />
      </Suspense>
    </AreaGate>
  );
}
