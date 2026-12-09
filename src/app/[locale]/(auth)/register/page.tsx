import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthSplit, CustomerShowcase } from '@/components/auth/auth-split';
import { RegisterForm } from '@/components/auth/register-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.register.title'), robots: { index: false } };
}

/** AU02 — create a customer account, then confirm the emailed code. */
export default function Page() {
  return (
    <AuthSplit aside={<CustomerShowcase />}>
      <Suspense>
        <RegisterForm />
      </Suspense>
    </AuthSplit>
  );
}
