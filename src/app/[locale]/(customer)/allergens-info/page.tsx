import type { Metadata } from 'next';
import { brandify, LegalPage } from '@/components/customer/legal-page';
import { LEGAL } from '@/content/legal';
import { getLocale } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const doc = LEGAL['allergens-info'][await getLocale()];
  return { title: doc.title, description: brandify(doc.intro) };
}

/** C18 — allergens-info. */
export default async function Page() {
  return (
    <LegalPage doc={LEGAL['allergens-info'][await getLocale()]}></LegalPage>
  );
}
