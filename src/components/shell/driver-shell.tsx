'use client';

import { useCallback, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CloudUpload } from 'lucide-react';
import { OfflineBanner } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { useT } from '@/i18n/client';
import { driverErrorMessage } from '@/lib/driver/errors';
import { useOutbox, useOutboxReplay, type ReplayOutcome } from '@/lib/driver/outbox';
import { refreshDriver } from '@/lib/driver/tasks';
import { BottomTabBar } from './bottom-tab-bar';
import { LanguageSwitch } from './language-switch';
import { LogoutButton } from './logout-button';

/** Driver PWA shell: top bar (restaurant and role) + bottom tabs (Opgaver · Historik · Vagt), phone-first (08). */
export function DriverShell({ workplace, children }: { workplace: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="sticky top-0 z-20 flex min-h-14 items-center gap-2 border-b border-border-subtle bg-surface px-4">
        <div className="flex min-w-0 flex-1">{workplace}</div>
        <LanguageSwitch />
        <LogoutButton loginPath="/delivery/login" />
      </header>
      <OfflineBanner />
      <OutboxSync />
      <main id="main" className="mx-auto w-full max-w-xl flex-1 px-4 pt-4 pb-24">
        {children}
      </main>
      <BottomTabBar set="driver" />
    </div>
  );
}

/** Sends actions saved offline when the connection is back, and says how many are still waiting. */
function OutboxSync() {
  const t = useT();
  const queryClient = useQueryClient();
  const waiting = useOutbox().length;
  const onOutcome = useCallback(
    (o: ReplayOutcome) => {
      if (o.sent.length) toast.success({ title: t('driver.offline.sent', { count: o.sent.length }) });
      for (const { action, error } of o.rejected)
        toast.error({ title: t('driver.offline.rejected', { number: action.orderNumber, reason: driverErrorMessage(t, error) }) });
    },
    [t],
  );
  const refresh = useCallback(() => refreshDriver(queryClient), [queryClient]);
  useOutboxReplay(onOutcome, refresh);
  if (!waiting) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-warning-tint px-4 py-2 text-caption font-semibold text-warning-ink">
      <CloudUpload aria-hidden className="size-4" />
      {t('driver.offline.pending', { count: waiting })}
    </div>
  );
}
