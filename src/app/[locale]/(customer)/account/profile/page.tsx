import type { Metadata } from 'next';
import { ProfileView } from '@/components/customer/profile-view';
import { AccountGate } from '@/components/customer/account-area';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.profile.title'), robots: { index: false } };
}

/** C14 — Profile. */
export default function Page() {
  return (
    <AccountGate>
      <ProfileView />
    </AccountGate>
  );
}
