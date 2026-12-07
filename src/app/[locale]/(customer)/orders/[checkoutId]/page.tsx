import type { Metadata } from 'next';
import { Suspense } from 'react';
import { OrderView } from '@/components/customer/order-view';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.history.details'), robots: { index: false } };
}

/** C10 — Order confirmation and tracking (the link in the confirmation email). */
export default function OrderPage() {
  return (
    <Suspense>
      <OrderView />
    </Suspense>
  );
}
