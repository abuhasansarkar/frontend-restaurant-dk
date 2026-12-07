import { AreaGate } from '@/components/auth/area-gate';
import { ComingSoon } from '@/components/shell/coming-soon';

export default function DriverTasksPage() {
  return (
    <AreaGate>
      <ComingSoon titleKey="nav.driver.tasks" spec="docs/frontend-ui-design/pages/delivery/D03-task-list.md" />
    </AreaGate>
  );
}
