import { AreaGate } from '@/components/auth/area-gate';
import { DashboardPage } from '@/components/admin/dashboard';

/** AD01 — dashboard (super widgets: SA01). */
export default function DashboardRoute() {
  return (
    <AreaGate>
      <DashboardPage />
    </AreaGate>
  );
}
