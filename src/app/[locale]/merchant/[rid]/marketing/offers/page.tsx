import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { OffersPage } from '@/components/merchant/offers';

/** F42 — timed offers: lower prices on chosen dishes, days and hours. */
export default function OffersRoute() {
  return (
    <AreaGate>
      <Permitted permission="coupon.manage">
        <OffersPage />
      </Permitted>
    </AreaGate>
  );
}
