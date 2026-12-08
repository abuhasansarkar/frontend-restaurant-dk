import { AreaGate } from '@/components/auth/area-gate';
import { FeesPage } from '@/components/admin/platform';

/** SA09 — fees & statements (0 %). */
export default function FeesRoute() {
  return (
    <AreaGate>
      <FeesPage />
    </AreaGate>
  );
}
