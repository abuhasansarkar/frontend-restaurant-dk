import type { Metadata } from 'next';
import { Suspense } from 'react';
import { VerifyEmailLink } from '@/components/auth/verify-email-link';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.verify.checkEmailTitle'), robots: { index: false } };
}

/** AU03 — `/verify?token=`, the link in the verification email. */
export default function Page() {
  return (
    <Suspense>
      <VerifyEmailLink />
    </Suspense>
  );
}
