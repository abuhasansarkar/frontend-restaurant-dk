import { AreaGate } from '@/components/auth/area-gate';
import { LiveBoard } from '@/components/merchant/live-board';
import { Permitted } from '@/components/merchant/permitted';

export default function LiveOrdersPage() {
  return (
    <AreaGate>
      <Permitted permission="order.read">
        <LiveBoard />
      </Permitted>
    </AreaGate>
  );
}
