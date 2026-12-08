import { AreaGate } from '@/components/auth/area-gate';
import { MerchantsPage } from '@/components/admin/partners';

/** AD04 — merchants. */
export default function MerchantsRoute() {
  return (
    <AreaGate>
      <MerchantsPage />
    </AreaGate>
  );
}
