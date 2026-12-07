import type { Metadata } from 'next';
import { CheckoutView } from '@/components/customer/checkout-view';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.checkout.title'), robots: { index: false } };
}

/** C08 — Checkout. */
export default function CheckoutPage() {
  return <CheckoutView />;
}
