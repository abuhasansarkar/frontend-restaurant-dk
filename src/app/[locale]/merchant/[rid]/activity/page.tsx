import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { ActivityPage } from '@/components/merchant/activity';

/** M19 — activity log (audit trail of the restaurant). */
export default function ActivityRoute() {
  return (
    <AreaGate>
      <Permitted permission="activity.read">
        <ActivityPage />
      </Permitted>
    </AreaGate>
  );
}
