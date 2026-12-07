import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { CityLanding, cityMetadata } from '@/components/customer/city-landing';

export async function generateMetadata({ params }: PageProps<'/[locale]/[city]'>): Promise<Metadata> {
  return cityMetadata(params);
}

/** C03 — City landing page (e.g. /aarhus). Params are runtime data, so they are read inside Suspense. */
export default function CityPage({ params }: PageProps<'/[locale]/[city]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-lg" />}>
      <CityLanding params={params} />
    </Suspense>
  );
}
