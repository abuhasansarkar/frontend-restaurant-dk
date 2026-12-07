import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { OpeningHours } from '@/components/merchant/opening-hours';

/** M04 — opening hours, special days, pause and prep time. */
export default function HoursPage() {
  return (
    <AreaGate>
      <Permitted permission="restaurant.read">
        <OpeningHours />
      </Permitted>
    </AreaGate>
  );
}
