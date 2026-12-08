import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { NotificationsPage } from '@/components/merchant/business';

/** M20 — alerts on this device (every staff member). */
export default function NotificationsRoute() {
  return (
    <AreaGate>
      <Permitted permission="order.read">
        <NotificationsPage />
      </Permitted>
    </AreaGate>
  );
}
