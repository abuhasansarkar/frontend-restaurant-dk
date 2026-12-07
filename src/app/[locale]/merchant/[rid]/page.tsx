import { AreaGate } from '@/components/auth/area-gate';
import { MerchantDashboard } from '@/components/merchant/dashboard';
import { LiveBoard } from '@/components/merchant/live-board';
import { Permitted } from '@/components/merchant/permitted';

/** M02 dashboard; staff without reports (cashiers) land on the live board instead. */
export default function MerchantDashboardPage() {
  return (
    <AreaGate>
      <Permitted permission="report.read" fallback={<LiveBoard />}>
        <MerchantDashboard />
      </Permitted>
    </AreaGate>
  );
}
