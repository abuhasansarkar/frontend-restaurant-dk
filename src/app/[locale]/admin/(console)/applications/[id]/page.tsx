import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { ApplicationDetailPage } from '@/components/admin/partners';

/** AD03 — one application: approve or reject. */
export default function ApplicationdetailRoute() {
  return (
    <AreaGate>
      <Suspense>
        <ApplicationDetailPage />
      </Suspense>
    </AreaGate>
  );
}
