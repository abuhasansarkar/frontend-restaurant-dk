import { Suspense } from 'react';
import { MerchantArea } from '@/components/shell/merchant-area';

/** The go-live checklist sits in the merchant shell like the restaurant's own pages. */
export default function OnboardingLayout({ children }: LayoutProps<'/[locale]/merchant/onboarding/[rid]'>) {
  return (
    <Suspense>
      <MerchantArea>{children}</MerchantArea>
    </Suspense>
  );
}
