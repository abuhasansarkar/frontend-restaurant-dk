'use client';

import { useRouter } from 'next/navigation';
import { Store } from 'lucide-react';
import { NativeSelect } from '@/components/ui/field';
import { useHref, useT } from '@/i18n/client';

/** Switch between the merchant's restaurants (02 §3.5). Hidden when there is only one. */
export function RestaurantSwitcher({
  restaurants,
  currentId,
}: {
  restaurants: Array<{ id: string; name: string }>;
  currentId: string;
}) {
  const t = useT();
  const router = useRouter();
  const href = useHref();
  const current = restaurants.find((r) => r.id === currentId);
  if (restaurants.length <= 1) {
    return (
      <p className="flex items-center gap-2 px-1 text-caption font-semibold text-ink-800">
        <Store aria-hidden className="size-4 shrink-0 text-ink-500" />
        <span className="truncate">{current?.name}</span>
      </p>
    );
  }
  return (
    <label className="flex flex-col gap-1">
      <span className="px-1 text-[0.75rem] font-semibold tracking-wide text-ink-500 uppercase">{t('nav.restaurant')}</span>
      <NativeSelect value={currentId} onChange={(e) => router.push(href(`/merchant/${e.target.value}`))}>
        {restaurants.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}
