import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { CityLanding, cityMetadata } from '@/components/customer/city-landing';

export async function generateMetadata({ params }: PageProps<'/[locale]/[city]/[cuisine]'>): Promise<Metadata> {
  return cityMetadata(params);
}

/** C03 — City + cuisine landing page (e.g. /aarhus/pizza). */
export default function CityCuisinePage({ params }: PageProps<'/[locale]/[city]/[cuisine]'>) {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-lg" />}>
      <CityLanding params={params} />
    </Suspense>
  );
}
