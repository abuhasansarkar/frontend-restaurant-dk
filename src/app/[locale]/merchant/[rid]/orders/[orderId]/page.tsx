import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { OrderDetail } from '@/components/merchant/order-detail';
import { Permitted } from '@/components/merchant/permitted';

export default function OrderDetailPage() {
  return (
    <AreaGate>
      <Permitted permission="order.read">
        {/* Reads the order id from the URL. */}
        <Suspense>
          <OrderDetail />
        </Suspense>
      </Permitted>
    </AreaGate>
  );
}
