import type { Metadata } from 'next';
import { PickupView } from '@/components/customer/pickup-view';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.pickup.title') };
}

/** C02 pickup — restaurants nearby on a map. */
export default function PickupPage() {
  return <PickupView />;
}
