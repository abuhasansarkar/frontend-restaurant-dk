import type { Metadata } from 'next';
import { CookieChoices } from '@/components/customer/cookie-choices';
import { brandify, LegalPage } from '@/components/customer/legal-page';
import { LEGAL } from '@/content/legal';
import { getLocale } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const doc = LEGAL['cookies'][await getLocale()];
  return { title: doc.title, description: brandify(doc.intro) };
}

/** C18 — cookies. */
export default async function Page() {
  return (
    <LegalPage doc={LEGAL['cookies'][await getLocale()]}>
      <CookieChoices />
    </LegalPage>
  );
}
