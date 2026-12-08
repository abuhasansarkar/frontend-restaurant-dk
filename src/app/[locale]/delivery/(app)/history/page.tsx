import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { HistoryPage } from '@/components/driver/shift';

/** D07 — finished deliveries. */
export default function HistoryRoute() {
  return (
    <AreaGate>
      <Suspense>
        <HistoryPage />
      </Suspense>
    </AreaGate>
  );
}
