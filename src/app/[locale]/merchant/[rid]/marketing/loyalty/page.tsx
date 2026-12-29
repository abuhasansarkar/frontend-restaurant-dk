import { AreaGate } from '@/components/auth/area-gate';
import { LoyaltyPage } from '@/components/merchant/loyalty';
import { Permitted } from '@/components/merchant/permitted';

/** F40 — the restaurant's stamp card. */
export default function LoyaltyRoute() {
  return (
    <AreaGate>
      <Permitted permission="coupon.manage">
        <LoyaltyPage />
      </Permitted>
    </AreaGate>
  );
}
