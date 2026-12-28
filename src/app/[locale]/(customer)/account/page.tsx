import type { Metadata } from 'next';
import { AccountGate } from '@/components/customer/account-area';
import { AccountOverview } from '@/components/customer/account-overview';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.account.title'), robots: { index: false } };
}

/** The account's front page. */
export default function Page() {
  return (
    <AccountGate>
      <AccountOverview />
    </AccountGate>
  );
}
