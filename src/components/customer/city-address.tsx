'use client';

import { useRouter } from 'next/navigation';
import { locationActions } from '@/lib/customer/location';
import { useHref } from '@/i18n/client';
import { AddressSearch } from './address-search';

/** C03: entering an address switches to the personalised listing (with fees and times). */
export function CityAddress({ cuisine }: { cuisine?: string }) {
  const router = useRouter();
  const href = useHref();
  return (
    <AddressSearch
      allowArea
      className="max-w-xl"
      onSelect={(address) => {
        locationActions.setAddress(address);
        router.push(href(cuisine ? `/restaurants?cuisine=${encodeURIComponent(cuisine)}` : '/restaurants'));
      }}
    />
  );
}
