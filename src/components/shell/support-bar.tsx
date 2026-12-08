'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Headset } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api/client';
import { endSupportMode, readSupportMode, subscribeSupportMode, type SupportMode } from '@/lib/api/support-session';
import { formatTime } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';

/** The admin's running support session in this tab (F21); null when there is none or it has run out. */
export function useSupportMode(): SupportMode | null {
  const mode = useSyncExternalStore(
    subscribeSupportMode,
    () => readSupportMode(),
    () => null,
  );
  // Forget the session the moment it runs out, so the screens close without waiting for an API call.
  useEffect(() => {
    if (!mode) return;
    const timer = setTimeout(endSupportMode, Math.max(0, Date.parse(mode.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [mode]);
  return mode;
}

/** Banner over the merchant screens while an admin works there as support: who, until when, and the way out. */
export function SupportBar({ mode }: { mode: SupportMode }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const [ending, setEnding] = useState(false);

  async function end() {
    setEnding(true);
    try {
      await api.DELETE('/api/v1/admin/support-sessions/{id}', { params: { path: { id: mode.id } } });
      toast.success({ title: t('admin.support.ended') });
    } catch {
      // Already over on the server: leaving is still right.
    } finally {
      endSupportMode();
      router.push(href('/admin/support-sessions'));
    }
  }

  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-warning-ink/30 bg-warning-tint px-4 py-3 text-body text-warning-ink"
    >
      <Headset aria-hidden className="size-5 shrink-0" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">{t('admin.support.banner', { name: mode.restaurantName })}</span>{' '}
        {t('admin.support.bannerUntil', { time: formatTime(mode.expiresAt, locale) })}
      </p>
      <Link href={href('/admin/support-sessions')} className="text-caption font-semibold underline">
        {t('admin.support.backToAdmin')}
      </Link>
      <Button size="sm" variant="outline" loading={ending} onClick={() => void end()}>
        {t('admin.support.end')}
      </Button>
    </div>
  );
}
