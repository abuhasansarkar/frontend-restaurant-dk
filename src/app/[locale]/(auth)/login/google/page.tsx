import type { Metadata } from 'next';
import { Suspense } from 'react';
import { GoogleSignInComplete } from '@/components/auth/google-sign-in';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.google.signingIn'), robots: { index: false } };
}

/** `/login/google?next=` — the API sends the browser here after a Google sign-in (F02 §13). */
export default function Page() {
  return (
    <Suspense>
      <GoogleSignInComplete />
    </Suspense>
  );
}
