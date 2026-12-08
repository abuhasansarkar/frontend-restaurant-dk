import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { CouponsPage } from '@/components/merchant/coupons';

/** M12 — restaurant-funded coupons. */
export default function CouponsRoute() {
  return (
    <AreaGate>
      <Permitted permission="coupon.manage">
        <CouponsPage />
      </Permitted>
    </AreaGate>
  );
}
