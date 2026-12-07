import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { SettingsHub } from '@/components/merchant/settings-nav';

/** Settings — one card per settings page. */
export default function SettingsPage() {
  return (
    <AreaGate>
      <Permitted permission="restaurant.read">
        <SettingsHub />
      </Permitted>
    </AreaGate>
  );
}
