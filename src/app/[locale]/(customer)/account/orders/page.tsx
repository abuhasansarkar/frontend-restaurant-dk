import type { Metadata } from 'next';
import { OrderHistory } from '@/components/customer/order-history';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.history.title'), robots: { index: false } };
}

/** C11 — Order history. */
export default function OrdersPage() {
  return <OrderHistory />;
}
