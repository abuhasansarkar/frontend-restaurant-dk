import { AreaGate } from '@/components/auth/area-gate';
import { RestaurantsPage } from '@/components/admin/partners';

/** AD05 — restaurants. */
export default function RestaurantsRoute() {
  return (
    <AreaGate>
      <RestaurantsPage />
    </AreaGate>
  );
}
