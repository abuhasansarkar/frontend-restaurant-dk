import { AreaGate } from '@/components/auth/area-gate';
import { KdsShell } from '@/components/shell/kds-shell';
import { getT } from '@/i18n/server';

export default async function KitchenPage() {
  const t = await getT();
  return (
    <AreaGate>
      <KdsShell>
        <div className="flex min-h-[60dvh] flex-col items-center justify-center text-center">
          <p className="text-h2 font-semibold">{t('nav.kitchenDisplay')}</p>
          <p className="mt-2 text-kds-muted">{t('common.comingSoon')}</p>
          <code className="mt-2 text-caption text-kds-muted">docs/frontend-ui-design/pages/pos/P04-kitchen-display.md</code>
        </div>
      </KdsShell>
    </AreaGate>
  );
}
