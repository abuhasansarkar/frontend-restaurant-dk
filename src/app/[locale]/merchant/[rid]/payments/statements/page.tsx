import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { StatementsPage } from '@/components/merchant/payments';

/** M17 — monthly statements (owner). */
export default function StatementsRoute() {
  return (
    <AreaGate>
      <Permitted permission="report.export">
        <StatementsPage />
      </Permitted>
    </AreaGate>
  );
}
