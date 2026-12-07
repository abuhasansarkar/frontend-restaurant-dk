import { AreaGate } from '@/components/auth/area-gate';
import { ComingSoon } from '@/components/shell/coming-soon';

/** Driver pages not built yet (routes: docs/frontend-ui-design/03 §2.5). */
export default function DriverPlaceholderPage() {
  return (
    <AreaGate>
      <ComingSoon title="Driver" spec="docs/frontend-ui-design/03-navigation-and-user-flows.md §2.5" />
    </AreaGate>
  );
}
