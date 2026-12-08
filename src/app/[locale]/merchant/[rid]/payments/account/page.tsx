import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { Permitted } from '@/components/merchant/permitted';
import { PaymentAccountPage } from '@/components/merchant/payment-account';

/** M18 — the restaurant's own online-payment account (owner). */
export default function PaymentAccountRoute() {
  return (
    <AreaGate>
      <Permitted permission="payment.account.manage">
        <Suspense>
          <PaymentAccountPage />
        </Suspense>
      </Permitted>
    </AreaGate>
  );
}
