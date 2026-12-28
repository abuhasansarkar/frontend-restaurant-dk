'use client';

import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AreaFrame, useSessionArea } from '@/components/auth/area-gate';
import { Badge } from '@/components/ui/badge';
import { displayName } from '@/lib/auth/session';
import { useT } from '@/i18n/client';
import { AppShell } from './app-shell';
import { WorkplaceBadge } from './workplace';

const ENV = process.env.NEXT_PUBLIC_APP_ENV ?? 'dev';

/** Admin console (09/10): an admin session with TOTP; the nav is filtered by the admin role. Pages use `AreaGate`. */
export function AdminArea({ children }: { children: ReactNode }) {
  const t = useT();
  const { state, session } = useSessionArea((s) => !!s.admin);
  return (
    <AreaFrame
      state={state}
      loginPath="/admin/login"
      shell={(page) => (
        <AppShell
          area="admin"
          brandKey="brand.admin"
          role={session!.admin!.role}
          user={{ name: displayName(session!), roleKey: `role.${session!.admin!.role}` }}
          workplace={<WorkplaceBadge icon={<ShieldCheck />} name={t('shell.workplace.platform')} role={t(`shell.workplace.team.${session!.admin!.role}`)} />}
          topBarExtra={
            <Badge tone={ENV === 'prod' ? 'danger' : 'neutral'} className="uppercase">
              {ENV}
            </Badge>
          }
        >
          {page}
        </AppShell>
      )}
    >
      {children}
    </AreaFrame>
  );
}
