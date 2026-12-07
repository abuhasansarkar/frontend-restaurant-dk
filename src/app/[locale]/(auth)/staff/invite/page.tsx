import type { Metadata } from 'next';
import { Suspense } from 'react';
import { InviteForm } from '@/components/auth/invite-form';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('auth.invite.title'), robots: { index: false } };
}

/** AU05 — `/staff/invite?token=`, the link in the invitation email. */
export default function Page() {
  return (
    <Suspense>
      <InviteForm />
    </Suspense>
  );
}
