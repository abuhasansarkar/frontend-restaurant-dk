'use client';

import type { ReactNode } from 'react';
import { RequireSession } from '@/components/auth/require-session';
import { Badge } from '@/components/ui/badge';
import { displayName } from '@/lib/auth/session';
import { AppShell } from './app-shell';

const ENV = process.env.NEXT_PUBLIC_APP_ENV ?? 'dev';

/** Admin console (09/10): an admin session with TOTP; the nav is filtered by the admin role. */
export function AdminArea({ children }: { children: ReactNode }) {
  return (
    <RequireSession loginPath="/admin/login" allow={(s) => !!s.admin}>
      {(session) => (
        <AppShell
          area="admin"
          brandKey="brand.admin"
          role={session.admin!.role}
          user={{ name: displayName(session), roleKey: `role.${session.admin!.role}` }}
          topBarExtra={
            <Badge tone={ENV === 'prod' ? 'danger' : 'neutral'} className="uppercase">
              {ENV}
            </Badge>
          }
        >
          {children}
        </AppShell>
      )}
    </RequireSession>
  );
}
