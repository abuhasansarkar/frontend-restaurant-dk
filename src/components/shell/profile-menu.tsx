'use client';

import Link from 'next/link';
import { DropdownMenu } from 'radix-ui';
import { CircleHelp, LogOut, User } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { useLogout } from '@/lib/auth/use-logout';
import { useHref, useT } from '@/i18n/client';
import type { MessageKey } from '@/i18n/translate';

export interface ShellUser {
  name: string;
  /** e.g. `role.owner`, `role.support`. */
  roleKey?: MessageKey;
  avatarUrl?: string | null;
}

const itemClass =
  'flex h-10 cursor-pointer items-center gap-2 rounded-md px-2.5 text-body text-ink-800 outline-none data-[highlighted]:bg-surface-sunken data-[disabled]:opacity-50';

/** Avatar menu (02 §3.2): Profile, Help, Log out. */
export function ProfileMenu({
  user,
  profileHref,
  loginPath = '/login',
}: {
  user: ShellUser;
  /** Omit to hide the Profile item. */
  profileHref?: string;
  /** Where logging out lands. */
  loginPath?: string;
}) {
  const t = useT();
  const href = useHref();
  const logoutAndLeave = useLogout(loginPath);
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    await logoutAndLeave();
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="flex h-11 items-center gap-2.5 rounded-md px-1.5 text-left hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600"
        aria-label={`${t('common.profile')}: ${user.name}`}
      >
        <Avatar name={user.name} src={user.avatarUrl} size="sm" />
        <span className="hidden min-w-0 xl:block">
          <span className="block truncate text-caption font-semibold text-ink-900">{user.name}</span>
          {user.roleKey ? <span className="block text-[0.75rem] text-ink-500">{t(user.roleKey)}</span> : null}
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-56 rounded-lg border border-border-subtle bg-surface p-1.5 shadow-e2"
        >
          <div className="px-2.5 py-2 xl:hidden">
            <p className="text-caption font-semibold text-ink-900">{user.name}</p>
            {user.roleKey ? <p className="text-[0.75rem] text-ink-500">{t(user.roleKey)}</p> : null}
          </div>
          {profileHref ? (
            <DropdownMenu.Item asChild className={itemClass}>
              <Link href={href(profileHref)}>
                <User aria-hidden className="size-4" />
                {t('common.profile')}
              </Link>
            </DropdownMenu.Item>
          ) : null}
          <DropdownMenu.Item asChild className={itemClass}>
            <Link href={href('/help')}>
              <CircleHelp aria-hidden className="size-4" />
              {t('common.help')}
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-border-subtle" />
          <DropdownMenu.Item className={itemClass} disabled={busy} onSelect={logout}>
            <LogOut aria-hidden className="size-4" />
            {t('common.logout')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
