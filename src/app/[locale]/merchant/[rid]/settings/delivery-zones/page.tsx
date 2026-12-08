import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { DeliveryZones } from '@/components/merchant/delivery-zones';

/** M05 — delivery zones: list, priority, on/off, editor and an address test. */
export default function DeliveryZonesPage() {
  return (
    <AreaGate>
      <Permitted permission="restaurant.read">
        <DeliveryZones />
      </Permitted>
    </AreaGate>
  );
}
