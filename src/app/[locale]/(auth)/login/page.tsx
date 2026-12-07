import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/login-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.login.title'), robots: { index: false } };
}

/** AU01 — sign in. */
export default function Page() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
