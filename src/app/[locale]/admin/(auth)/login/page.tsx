import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/login-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.admin.title'), robots: { index: false } };
}

/** AU07 — admin sign-in; the TOTP step follows in the same card. */
export default function AdminLoginPage() {
  return (
    <Suspense>
      <LoginForm variant="admin" />
    </Suspense>
  );
}
