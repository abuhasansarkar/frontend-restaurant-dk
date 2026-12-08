import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { StaffPage } from '@/components/merchant/staff';

/** M13 — team: members, roles, invites. */
export default function TeamPage() {
  return (
    <AreaGate>
      <Permitted permission="staff.read">
        <StaffPage />
      </Permitted>
    </AreaGate>
  );
}
