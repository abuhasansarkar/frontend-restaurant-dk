'use client';

import { Wrench } from 'lucide-react';
import { usePlatformStatus } from '@/lib/customer/platform';
import { useT } from '@/i18n/client';

/** SA03: while the platform is in maintenance, ordering is paused; browsing and tracking still work. */
export function MaintenanceBanner() {
  const t = useT();
  const status = usePlatformStatus();
  if (!status.data?.maintenance) return null;
  return (
    <div role="status" className="bg-warning-tint">
      <p className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2 text-body text-warning-ink md:px-6">
        <Wrench aria-hidden className="size-4 shrink-0" />
        <span>
          <span className="font-semibold">{t('customer.maintenance.title')}</span> {t('customer.maintenance.body')}
        </span>
      </p>
    </div>
  );
}
