import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { DriversPage } from '@/components/merchant/deliveries';

/** D09 — the restaurant's drivers. */
export default function DriversRoute() {
  return (
    <AreaGate>
      <Permitted permission="delivery.manage">
        <DriversPage />
      </Permitted>
    </AreaGate>
  );
}
