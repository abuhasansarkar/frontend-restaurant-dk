import { AreaGate } from '@/components/auth/area-gate';
import { OrderHistory } from '@/components/merchant/order-history';
import { Permitted } from '@/components/merchant/permitted';

export default function OrderHistoryPage() {
  return (
    <AreaGate>
      <Permitted permission="order.read">
        <OrderHistory />
      </Permitted>
    </AreaGate>
  );
}
