import { AreaGate } from '@/components/auth/area-gate';
import { SettingsPage } from '@/components/admin/platform';

/** SA03 — platform settings. */
export default function SettingsRoute() {
  return (
    <AreaGate>
      <SettingsPage />
    </AreaGate>
  );
}
