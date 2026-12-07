import { AreaGate } from '@/components/auth/area-gate';
import { ComboList } from '@/components/merchant/combos';
import { Permitted } from '@/components/merchant/permitted';

/** M10 — meal deals (menuer). */
export default function CombosPage() {
  return (
    <AreaGate>
      <Permitted permission="menu.read">
        <ComboList />
      </Permitted>
    </AreaGate>
  );
}
