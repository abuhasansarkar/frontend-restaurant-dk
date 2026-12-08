import { AreaGate } from '@/components/auth/area-gate';
import { ApplicationsPage } from '@/components/admin/partners';

/** AD03 — merchant applications. */
export default function ApplicationsRoute() {
  return (
    <AreaGate>
      <ApplicationsPage />
    </AreaGate>
  );
}
