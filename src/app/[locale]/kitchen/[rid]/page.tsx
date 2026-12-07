import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { KitchenDisplay } from '@/components/kitchen/kitchen-display';

export default function KitchenPage() {
  return (
    <AreaGate>
      {/* Reads the restaurant id from the URL. */}
      <Suspense>
        <KitchenDisplay />
      </Suspense>
    </AreaGate>
  );
}
