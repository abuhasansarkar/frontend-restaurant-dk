import { AreaGate } from '@/components/auth/area-gate';
import { ComingSoon } from '@/components/shell/coming-soon';

/** Every merchant page not built yet (routes: docs/frontend-ui-design/03 §2.3–2.5). */
export default function MerchantPlaceholderPage() {
  return (
    <AreaGate>
      <ComingSoon title="Merchant" spec="docs/frontend-ui-design/03-navigation-and-user-flows.md §2.3" />
    </AreaGate>
  );
}
