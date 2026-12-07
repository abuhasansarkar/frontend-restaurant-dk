import type { Metadata } from 'next';
import { Showcase } from '@/components/design-system/showcase';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('design.title'), robots: { index: false, follow: false } };
}

/** Development reference for the Phase 1 tokens and components. Not linked from the product. */
export default function DesignSystemPage() {
  return <Showcase />;
}
