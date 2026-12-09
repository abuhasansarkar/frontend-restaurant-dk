import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthSplit, CustomerShowcase } from '@/components/auth/auth-split';
import { LoginForm } from '@/components/auth/login-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.login.title'), robots: { index: false } };
}

/** AU01 — customer sign in: restaurants on the left, the form on the right. */
export default function Page() {
  return (
    <AuthSplit aside={<CustomerShowcase />}>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthSplit>
  );
}
