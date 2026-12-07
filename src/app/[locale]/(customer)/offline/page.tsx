import type { Metadata } from 'next';
import { WifiOff } from 'lucide-react';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('system.offlineTitle'), robots: { index: false } };
}

/** Offline page served by the service worker when there is no connection (C19). */
export default async function OfflinePage() {
  const t = await getT();
  return (
    <div className="flex flex-col items-center py-20 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-brand-100 text-brand-800">
        <WifiOff aria-hidden className="size-8" />
      </span>
      <h1 className="mt-6 text-h1 font-bold text-ink-900">{t('system.offlineTitle')}</h1>
      <p className="mt-2 max-w-md text-body text-ink-600">{t('system.offlineBody')}</p>
    </div>
  );
}
