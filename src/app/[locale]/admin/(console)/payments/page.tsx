import { AreaGate } from '@/components/auth/area-gate';
import { PaymentsMonitorPage } from '@/components/admin/platform';

/** SA08 — payments & refunds (online payments not live yet). */
export default function PaymentsmonitorRoute() {
  return (
    <AreaGate>
      <PaymentsMonitorPage />
    </AreaGate>
  );
}
