import type { Metadata } from 'next';
import { HomeView } from '@/components/customer/home-view';
import { localizePath } from '@/i18n/config';
import { getLocale } from '@/i18n/server';
import { languageAlternates } from '@/lib/site';

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: { canonical: localizePath(await getLocale(), '/'), languages: languageAlternates('/') } };
}

/** C01 — Home. */
export default function HomePage() {
  return <HomeView />;
}
