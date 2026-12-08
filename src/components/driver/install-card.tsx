'use client';

import { Share, Smartphone, X } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { useInstallPrompt } from '@/lib/install-prompt';
import { useT } from '@/i18n/client';

/** D01 install card: "add to home screen", so the driver app opens full screen and keeps its offline pages. */
export function InstallCard() {
  const t = useT();
  const { state, install, dismiss } = useInstallPrompt();
  if (state.kind === 'hidden') return null;
  return (
    <section aria-labelledby="install-title" className="flex items-start gap-3 rounded-lg border border-brand-600/40 bg-brand-50 p-4">
      <Smartphone aria-hidden className="mt-0.5 size-6 shrink-0 text-brand-800" />
      <div className="min-w-0 flex-1">
        <h2 id="install-title" className="text-body font-semibold text-ink-900">
          {t('driver.install.title')}
        </h2>
        {state.kind === 'ios' ? (
          <p className="mt-1 text-caption text-ink-800">
            {t('driver.install.iosBefore')} <Share aria-label={t('driver.install.share')} className="inline size-4 align-text-bottom" />{' '}
            {t('driver.install.iosAfter')}
          </p>
        ) : (
          <>
            <p className="mt-1 text-caption text-ink-800">{t('driver.install.body')}</p>
            <Button size="sm" className="mt-3" onClick={() => void install()}>
              {t('driver.install.action')}
            </Button>
          </>
        )}
      </div>
      <IconButton size="sm" label={t('driver.install.dismiss')} onClick={dismiss}>
        <X />
      </IconButton>
    </section>
  );
}
