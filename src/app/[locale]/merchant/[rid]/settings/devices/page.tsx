import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { DevicesPage } from '@/components/merchant/devices';

/** M14 — kitchen screens and POS terminals. */
export default function DevicesRoute() {
  return (
    <AreaGate>
      <Permitted permission="staff.read">
        <DevicesPage />
      </Permitted>
    </AreaGate>
  );
}
