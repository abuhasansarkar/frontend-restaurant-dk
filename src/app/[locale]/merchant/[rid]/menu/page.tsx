import { AreaGate } from '@/components/auth/area-gate';
import { MenuOverview } from '@/components/merchant/menu-overview';
import { Permitted } from '@/components/merchant/permitted';

export default function MenuPage() {
  return (
    <AreaGate>
      <Permitted permission="menu.read">
        <MenuOverview />
      </Permitted>
    </AreaGate>
  );
}
