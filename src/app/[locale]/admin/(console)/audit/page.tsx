import { AreaGate } from '@/components/auth/area-gate';
import { AuditPage } from '@/components/admin/platform';

/** SA05 — audit log. */
export default function AuditRoute() {
  return (
    <AreaGate>
      <AuditPage />
    </AreaGate>
  );
}
