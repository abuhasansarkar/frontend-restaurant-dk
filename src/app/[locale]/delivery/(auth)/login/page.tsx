import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/login-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.driver.title'), robots: { index: false } };
}

/** D01 — driver sign-in (email + password; the backend has no phone login). */
export default function DriverLoginPage() {
  return (
    <Suspense>
      <LoginForm variant="driver" />
    </Suspense>
  );
}
