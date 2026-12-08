import { AreaGate } from '@/components/auth/area-gate';
import { AdminUsersPage } from '@/components/admin/platform';

/** SA02 — admin users & roles. */
export default function AdminusersRoute() {
  return (
    <AreaGate>
      <AdminUsersPage />
    </AreaGate>
  );
}
