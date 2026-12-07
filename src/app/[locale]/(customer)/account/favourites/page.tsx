import type { Metadata } from 'next';
import { FavouritesView } from '@/components/customer/favourites-view';
import { AccountGate } from '@/components/customer/account-area';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.favourites.title'), robots: { index: false } };
}

/** C13 — Favourites. */
export default function Page() {
  return (
    <AccountGate>
      <FavouritesView />
    </AccountGate>
  );
}
