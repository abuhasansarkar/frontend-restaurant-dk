import { AreaGate } from '@/components/auth/area-gate';
import { AreaNotFound } from '@/components/shell/area-not-found';

/** Any admin path without a page: a not-found state inside the console shell. */
export default function AdminUnknownPage() {
  return (
    <AreaGate>
      <AreaNotFound home="/admin" />
    </AreaGate>
  );
}
