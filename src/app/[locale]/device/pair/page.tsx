import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DevicePairForm } from '@/components/auth/device-pair-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.device.title'), robots: { index: false } };
}

/** AU06 — pair a kitchen screen. */
export default function Page() {
  return (
    <Suspense>
      <DevicePairForm />
    </Suspense>
  );
}
