import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { RestaurantProfile } from '@/components/merchant/restaurant-profile';

/** M03 — restaurant profile. */
export default function ProfilePage() {
  return (
    <AreaGate>
      <Permitted permission="restaurant.write">
        <RestaurantProfile />
      </Permitted>
    </AreaGate>
  );
}
