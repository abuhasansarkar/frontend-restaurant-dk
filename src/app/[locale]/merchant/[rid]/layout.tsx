import { Suspense } from 'react';
import { MerchantArea } from '@/components/shell/merchant-area';

export default function MerchantLayout({ children }: LayoutProps<'/[locale]/merchant/[rid]'>) {
  // MerchantArea reads the restaurant id from the URL, so it renders inside Suspense.
  return (
    <Suspense>
      <MerchantArea>{children}</MerchantArea>
    </Suspense>
  );
}
