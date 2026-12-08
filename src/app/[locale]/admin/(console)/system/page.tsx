import { AreaGate } from '@/components/auth/area-gate';
import { SystemPage } from '@/components/admin/platform';

/** SA07 — system health & outbox. */
export default function SystemRoute() {
  return (
    <AreaGate>
      <SystemPage />
    </AreaGate>
  );
}
