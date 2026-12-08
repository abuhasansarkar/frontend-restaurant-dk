import { AreaGate } from '@/components/auth/area-gate';
import { SupportSessionsPage } from '@/components/admin/operations';

/** AD14 — support sessions. */
export default function SupportsessionsRoute() {
  return (
    <AreaGate>
      <SupportSessionsPage />
    </AreaGate>
  );
}
