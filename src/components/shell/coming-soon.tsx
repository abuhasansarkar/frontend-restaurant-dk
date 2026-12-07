import { Construction } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { getT } from '@/i18n/server';
import type { MessageKey } from '@/i18n/translate';
import { PageHeader } from './page-header';

/** Placeholder for pages built in later phases. Points to the page spec. */
export async function ComingSoon({ titleKey, title, spec }: { titleKey?: MessageKey; title?: string; spec: string }) {
  const t = await getT();
  return (
    <>
      <PageHeader title={titleKey ? t(titleKey) : title} />
      <Card className="flex flex-col items-center px-6 py-16 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-brand-50 text-brand-800">
          <Construction aria-hidden className="size-7" />
        </span>
        <p className="mt-4 text-body-lg text-ink-800">{t('common.comingSoon')}</p>
        <p className="mt-2 text-caption text-ink-500">
          {t('common.specLink')}: <code className="rounded bg-surface-sunken px-1.5 py-0.5">{spec}</code>
        </p>
      </Card>
    </>
  );
}
