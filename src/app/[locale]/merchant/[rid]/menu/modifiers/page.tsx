import { AreaGate } from '@/components/auth/area-gate';
import { ModifierGroups } from '@/components/merchant/modifier-groups';
import { Permitted } from '@/components/merchant/permitted';

/** M09 — option groups (tilvalgsgrupper). */
export default function ModifierGroupsPage() {
  return (
    <AreaGate>
      <Permitted permission="menu.write">
        <ModifierGroups />
      </Permitted>
    </AreaGate>
  );
}
