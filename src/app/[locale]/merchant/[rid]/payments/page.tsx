import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { PaymentsPage } from '@/components/merchant/payments';

/** M17 — payments, fees (0 % commission) and monthly statements. */
export default function PaymentsRoute() {
  return (
    <AreaGate>
      <Permitted permission="report.read">
        <PaymentsPage />
      </Permitted>
    </AreaGate>
  );
}
