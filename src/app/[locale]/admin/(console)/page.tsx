import { AreaGate } from '@/components/auth/area-gate';
import { ComingSoon } from '@/components/shell/coming-soon';

export default function AdminDashboardPage() {
  return (
    <AreaGate>
      <ComingSoon titleKey="nav.admin.dashboard" spec="docs/frontend-ui-design/pages/admin/AD01-dashboard.md" />
    </AreaGate>
  );
}
