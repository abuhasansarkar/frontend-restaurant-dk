import { AreaGate } from '@/components/auth/area-gate';
import { Dac7Page } from '@/components/admin/platform';

/** SA06 — DAC7 export. */
export default function Dac7Route() {
  return (
    <AreaGate>
      <Dac7Page />
    </AreaGate>
  );
}
