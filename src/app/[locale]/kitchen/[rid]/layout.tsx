import { Suspense } from 'react';
import { KitchenArea } from '@/components/shell/kitchen-area';

export default function KitchenLayout({ children }: LayoutProps<'/[locale]/kitchen/[rid]'>) {
  return (
    <Suspense>
      <KitchenArea>{children}</KitchenArea>
    </Suspense>
  );
}
