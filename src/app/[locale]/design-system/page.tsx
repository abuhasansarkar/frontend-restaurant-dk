import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Showcase } from '@/components/design-system/showcase';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('design.title'), robots: { index: false, follow: false } };
}

/** Development reference for the Phase 1 tokens and components. Not part of the live site. */
export default function DesignSystemPage() {
  if (process.env.NEXT_PUBLIC_APP_ENV === 'production') notFound();
  return <Showcase />;
}
