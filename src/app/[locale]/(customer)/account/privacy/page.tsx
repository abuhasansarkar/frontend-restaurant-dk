import type { Metadata } from 'next';
import { PrivacyView } from '@/components/customer/privacy-view';
import { AccountGate } from '@/components/customer/account-area';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.privacy.title'), robots: { index: false } };
}

/** C17 — Privacy, data export and account deletion. */
export default function Page() {
  return (
    <AccountGate>
      <PrivacyView />
    </AccountGate>
  );
}
