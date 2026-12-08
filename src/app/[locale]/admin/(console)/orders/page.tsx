import { AreaGate } from '@/components/auth/area-gate';
import { OrdersPage } from '@/components/admin/operations';

/** AD06 — orders & checkouts. */
export default function OrdersRoute() {
  return (
    <AreaGate>
      <OrdersPage />
    </AreaGate>
  );
}
