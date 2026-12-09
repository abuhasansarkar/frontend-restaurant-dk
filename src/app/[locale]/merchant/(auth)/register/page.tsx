import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthSplit, BusinessShowcase } from '@/components/auth/auth-split';
import { RegisterForm } from '@/components/auth/register-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.merchant.registerTitle'), robots: { index: false } };
}

/** Business sign-up: the owner's account; the CVR application (M01) follows after sign-in. */
export default function Page() {
  return (
    <AuthSplit aside={<BusinessShowcase mode="register" />}>
      <Suspense>
        <RegisterForm variant="merchant" />
      </Suspense>
    </AuthSplit>
  );
}
