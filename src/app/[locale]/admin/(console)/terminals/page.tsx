import { AreaGate } from '@/components/auth/area-gate';
import { TerminalsPage } from '@/components/admin/partners';

/** AD12 — sold terminals import. */
export default function TerminalsRoute() {
  return (
    <AreaGate>
      <TerminalsPage />
    </AreaGate>
  );
}
