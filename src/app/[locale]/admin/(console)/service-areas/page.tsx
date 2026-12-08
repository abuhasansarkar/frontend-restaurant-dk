import { AreaGate } from '@/components/auth/area-gate';
import { ServiceAreasPage } from '@/components/admin/catalog';

/** AD11 — service areas. */
export default function ServiceareasRoute() {
  return (
    <AreaGate>
      <ServiceAreasPage />
    </AreaGate>
  );
}
