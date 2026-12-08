import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ApplyPage } from '@/components/merchant/apply';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('merchant.apply.title'), robots: { index: false } };
}

/** M01 — owner application and its status. */
export default function Page() {
  return (
    <Suspense>
      <ApplyPage />
    </Suspense>
  );
}
