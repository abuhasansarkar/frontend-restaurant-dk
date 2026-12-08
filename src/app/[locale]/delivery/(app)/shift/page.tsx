import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { ShiftPage } from '@/components/driver/shift';

/** D02 — start and end a shift. */
export default function ShiftRoute() {
  return (
    <AreaGate>
      <Suspense>
        <ShiftPage />
      </Suspense>
    </AreaGate>
  );
}
