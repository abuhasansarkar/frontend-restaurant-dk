import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SearchView } from '@/components/customer/search-view';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('customer.search.title'), robots: { index: false } };
}

/** C06 — Search. */
export default function SearchPage() {
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
