import { Suspense } from 'react';
import { AreaGate } from '@/components/auth/area-gate';
import { AreaNotFound } from '@/components/shell/area-not-found';

/** Any merchant path without a page: a not-found state inside the back-office shell. */
export default function MerchantUnknownPage({ params }: PageProps<'/[locale]/merchant/[rid]/[...slug]'>) {
  return (
    <AreaGate>
      <Suspense>
        <NotFoundHere params={params} />
      </Suspense>
    </AreaGate>
  );
}

async function NotFoundHere({ params }: { params: PageProps<'/[locale]/merchant/[rid]/[...slug]'>['params'] }) {
  const { rid } = await params;
  return <AreaNotFound home={`/merchant/${rid}`} />;
}
