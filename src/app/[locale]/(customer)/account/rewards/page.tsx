import type { Metadata } from 'next';
import { AccountGate } from '@/components/customer/account-area';
import { RewardsView } from '@/components/customer/rewards-view';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.rewards.title'), robots: { index: false } };
}

/** F40 — stamp cards and rewards. */
export default function Page() {
  return (
    <AccountGate>
      <RewardsView />
    </AccountGate>
  );
}
