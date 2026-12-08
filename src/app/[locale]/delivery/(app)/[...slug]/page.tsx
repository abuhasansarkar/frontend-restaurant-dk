import { AreaGate } from '@/components/auth/area-gate';
import { AreaNotFound } from '@/components/shell/area-not-found';

/** Any driver path without a page: a not-found state inside the driver app. */
export default function DriverUnknownPage() {
  return (
    <AreaGate>
      <AreaNotFound home="/delivery" />
    </AreaGate>
  );
}
