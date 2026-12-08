import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { SearchPage } from '@/components/admin/dashboard';

/** AD02 — global search. */
export default function SearchRoute() {
  return (
    <AreaGate>
      <Suspense>
        <SearchPage />
      </Suspense>
    </AreaGate>
  );
}
