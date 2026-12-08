import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { GoLivePage } from '@/components/merchant/onboarding';

/** M01 — go-live checklist. */
export default function GoLiveRoute() {
  return (
    <AreaGate>
      <Permitted permission="restaurant.write">
        <GoLivePage />
      </Permitted>
    </AreaGate>
  );
}
