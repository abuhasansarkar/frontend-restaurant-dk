import { Suspense } from 'react';
import { RestaurantView } from '@/components/customer/restaurant-view';

/** C04 — Restaurant details and menu. Data is fetched in the browser for the chosen address. */
export default function RestaurantPage() {
  return (
    <Suspense>
      <RestaurantView />
    </Suspense>
  );
}
