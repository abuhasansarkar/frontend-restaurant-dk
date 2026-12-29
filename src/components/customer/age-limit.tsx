'use client';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { usePlatformStatus } from '@/lib/customer/platform';
import { useT } from '@/i18n/client';

/** F37: dishes and drinks with an age limit (16 or 18). */

/** True when the item has an age limit and those cannot be ordered online here. */
export function useAgeBlocked(minAge: number | null | undefined): boolean {
  const status = usePlatformStatus();
  return !!minAge && status.data?.ageRestrictedOrdering !== true;
}

export function AgeBadge({ minAge }: { minAge: number | null | undefined }) {
  const t = useT();
  if (!minAge) return null;
  return (
    <Badge tone="warning" size="sm" className="align-middle">
      <span aria-hidden>{minAge}+</span>
      <span className="sr-only">{t('customer.age.limit', { age: minAge })}</span>
    </Badge>
  );
}

export function AgeNotice({ minAge }: { minAge: number | null | undefined }) {
  const t = useT();
  const blocked = useAgeBlocked(minAge);
  if (!minAge) return null;
  return (
    <Alert tone={blocked ? 'warning' : 'info'}>{blocked ? t('customer.age.notOnline', { age: minAge }) : t('customer.age.idNeeded', { age: minAge })}</Alert>
  );
}
