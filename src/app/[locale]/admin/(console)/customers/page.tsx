import { AreaGate } from '@/components/auth/area-gate';
import { CustomersPage } from '@/components/admin/operations';

/** AD07 — customers. */
export default function CustomersRoute() {
  return (
    <AreaGate>
      <CustomersPage />
    </AreaGate>
  );
}
