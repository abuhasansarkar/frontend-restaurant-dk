'use client';

import { LogOut } from 'lucide-react';
import { IconButton } from '@/components/ui/button';
import { useLogout } from '@/lib/auth/use-logout';
import { useT } from '@/i18n/client';

export function LogoutButton({ loginPath = '/login' }: { loginPath?: string }) {
  const t = useT();
  const logout = useLogout(loginPath);
  return (
    <IconButton label={t('common.logout')} onClick={logout}>
      <LogOut />
    </IconButton>
  );
}
