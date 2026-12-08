import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { PickupSettings } from '@/components/merchant/pickup-settings';

/** M06 — delivery and pickup on/off, pickup payment and order times. */
export default function PickupPage() {
  return (
    <AreaGate>
      <Permitted permission="restaurant.read">
        <PickupSettings />
      </Permitted>
    </AreaGate>
  );
}
