import { AreaGate } from '@/components/auth/area-gate';
import { CatalogPage } from '@/components/admin/catalog';

/** AD10 — cuisines & banners. */
export default function CatalogRoute() {
  return (
    <AreaGate>
      <CatalogPage />
    </AreaGate>
  );
}
