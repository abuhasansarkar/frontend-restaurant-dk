import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { BusinessPage } from '@/components/merchant/business';

/** M20 — the company behind the restaurants (owner). */
export default function BusinessRoute() {
  return (
    <AreaGate>
      <Permitted permission="merchant.settings.write">
        <BusinessPage />
      </Permitted>
    </AreaGate>
  );
}
