import type { Metadata } from 'next';
import { AddressesView } from '@/components/customer/addresses-view';
import { AccountGate } from '@/components/customer/account-area';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.addresses.title'), robots: { index: false } };
}

/** C15 — Saved addresses. */
export default function Page() {
  return (
    <AccountGate>
      <AddressesView />
    </AccountGate>
  );
}
