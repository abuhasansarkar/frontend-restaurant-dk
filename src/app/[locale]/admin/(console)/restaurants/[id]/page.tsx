import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { RestaurantDetailPage } from '@/components/admin/partners';

/** AD05 — one restaurant. */
export default function RestaurantdetailRoute() {
  return (
    <AreaGate>
      <Suspense>
        <RestaurantDetailPage />
      </Suspense>
    </AreaGate>
  );
}
