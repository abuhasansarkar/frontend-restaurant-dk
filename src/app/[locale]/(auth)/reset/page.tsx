import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ResetPage } from '@/components/auth/reset-forms';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.reset.title'), robots: { index: false } };
}

/** AU04 — `/reset` asks for the email; `/reset?token=` (the emailed link) sets the new password. */
export default function Page() {
  return (
    <Suspense>
      <ResetPage />
    </Suspense>
  );
}
