import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { DispatchPage } from '@/components/merchant/deliveries';

/** D08 — dispatch and assignment board. */
export default function DeliveriesRoute() {
  return (
    <AreaGate>
      <Permitted permission="delivery.manage">
        <DispatchPage />
      </Permitted>
    </AreaGate>
  );
}
