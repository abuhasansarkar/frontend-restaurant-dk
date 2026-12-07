import { AreaGate } from '@/components/auth/area-gate';
import { MenuImport } from '@/components/merchant/menu-import';
import { Permitted } from '@/components/merchant/permitted';

/** M11 — import a menu from CSV or JSON (check first, then import). */
export default function MenuImportPage() {
  return (
    <AreaGate>
      <Permitted permission="menu.write">
        <MenuImport />
      </Permitted>
    </AreaGate>
  );
}
