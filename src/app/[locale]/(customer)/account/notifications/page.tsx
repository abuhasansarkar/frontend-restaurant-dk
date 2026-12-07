import type { Metadata } from 'next';
import { NotificationsView } from '@/components/customer/notifications-view';
import { AccountGate } from '@/components/customer/account-area';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.notifications.title'), robots: { index: false } };
}

/** C16 — Notifications and settings. */
export default function Page() {
  return (
    <AccountGate>
      <NotificationsView />
    </AccountGate>
  );
}
