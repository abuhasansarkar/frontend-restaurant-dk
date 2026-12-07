import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReviewView } from '@/components/customer/review-view';
import { AccountGate } from '@/components/customer/account-area';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.order.review'), robots: { index: false } };
}

/** C12 — Write (or edit) a review. */
export default function ReviewPage() {
  return (
    <Suspense>
      <AccountGate>
        <ReviewView />
      </AccountGate>
    </Suspense>
  );
}
