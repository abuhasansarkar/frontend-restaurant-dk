import { AreaGate } from '@/components/auth/area-gate';
import { TemplatesPage } from '@/components/admin/platform';

/** SA04 — notification templates. */
export default function TemplatesRoute() {
  return (
    <AreaGate>
      <TemplatesPage />
    </AreaGate>
  );
}
