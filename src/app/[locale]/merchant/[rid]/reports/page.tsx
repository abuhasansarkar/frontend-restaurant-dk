import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { ReportsPage } from '@/components/merchant/reports';

/** M16 — reports for a period (period and tab in the URL). */
export default function ReportsRoute() {
  return (
    <AreaGate>
      <Permitted permission="report.read">
        <Suspense>
          <ReportsPage />
        </Suspense>
      </Permitted>
    </AreaGate>
  );
}
