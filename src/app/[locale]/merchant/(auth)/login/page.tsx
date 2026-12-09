import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthSplit, BusinessShowcase } from '@/components/auth/auth-split';
import { LoginForm } from '@/components/auth/login-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.merchant.title'), robots: { index: false } };
}

/** Business sign in: owners, managers and staff open the back office. */
export default function Page() {
  return (
    <AuthSplit aside={<BusinessShowcase mode="login" />}>
      <Suspense>
        <LoginForm variant="merchant" />
      </Suspense>
    </AuthSplit>
  );
}
