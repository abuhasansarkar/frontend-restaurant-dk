import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminInviteForm } from '@/components/auth/admin-invite-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.adminInvite.title'), robots: { index: false } };
}

/** SA02 — `/admin-invite?token=`, the link in the admin invitation email. */
export default function Page() {
  return (
    <Suspense>
      <AdminInviteForm />
    </Suspense>
  );
}
