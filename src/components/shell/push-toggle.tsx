'use client';

import { Switch } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { useT } from '@/i18n/client';
import type { MessageKey } from '@/i18n/translate';
import { usePush } from '@/lib/pwa';

/** Push on/off for this browser (F18 §8). When push can't be used, the reason is shown instead of a switch. */
export function PushToggle({ description }: { description: MessageKey }) {
  const t = useT();
  const { state, busy, enable, disable, refresh } = usePush();
  if (state === 'error')
    return (
      <button type="button" className="text-body font-semibold underline" onClick={() => void refresh()}>
        {t('push.retry')}
      </button>
    );
  if (state === 'loading') return <Skeleton className="h-10" />;
  if (state === 'unsupported' || state === 'unavailable' || state === 'denied') {
    return (
      <div>
        <p className="text-body text-ink-900">{t('push.label')}</p>
        <p className="text-caption text-ink-600">{t(`push.${state}`)}</p>
      </div>
    );
  }
  return (
    <Switch
      label={t('push.label')}
      description={t(description)}
      checked={state === 'on'}
      disabled={busy}
      onCheckedChange={(on) =>
        void (on ? enable() : disable()).then(
          (changed) => {
            if (changed) toast.success({ title: t(on ? 'push.on' : 'push.off') });
          },
          () => toast.error({ title: t('push.failed') }),
        )
      }
    />
  );
}
