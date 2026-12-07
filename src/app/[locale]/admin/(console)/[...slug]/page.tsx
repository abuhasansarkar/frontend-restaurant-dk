import { AreaGate } from '@/components/auth/area-gate';
import { ComingSoon } from '@/components/shell/coming-soon';

/** Every admin page not built yet (routes: docs/frontend-ui-design/03 §2.6). */
export default function AdminPlaceholderPage() {
  return (
    <AreaGate>
      <ComingSoon title="Admin" spec="docs/frontend-ui-design/03-navigation-and-user-flows.md §2.6" />
    </AreaGate>
  );
}
