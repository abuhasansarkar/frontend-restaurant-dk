'use client';

import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { api, type Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { cn } from '@/lib/cn';
import type { ExactAddress, SelectedAddress } from '@/lib/customer/location';
import { useDebounced } from '@/lib/use-debounced';
import { useT } from '@/i18n/client';

type Suggestion = Schemas['AddressSuggestion'];
type Area = Schemas['PostcodeArea'];

function toSelected(a: { providerId: string; text: string; postcode: string; city: string }, loc: { lat: number; lng: number }): ExactAddress {
  return { providerId: a.providerId, text: a.text, postcode: a.postcode, city: a.city, lat: loc.lat, lng: loc.lng };
}

/**
 * Danish address autocomplete (C01 hero, address dialog). A combobox: arrow keys move through
 * suggestions, Enter picks. "Use my location" reverse-geocodes the browser position.
 * With `allowArea` a postcode offers the whole area first, for looking around without an address.
 */
export function AddressSearch({
  autoFocus,
  size = 'lg',
  className,
  ...target
}: {
  autoFocus?: boolean;
  size?: 'md' | 'lg';
  className?: string;
} & ({ allowArea: true; onSelect: (address: SelectedAddress) => void } | { allowArea?: false; onSelect: (address: ExactAddress) => void })) {
  const { onSelect } = target;
  const t = useT();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [nearby, setNearby] = useState<ExactAddress | null>(null);
  const q = useDebounced(query.trim(), 250);

  const suggestions = useQuery({
    queryKey: ['address-autocomplete', q],
    enabled: q.length >= 3,
    queryFn: async () => (await api.GET('/api/v1/addresses/autocomplete', { params: { query: { q } } })).data!,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const items = q.length >= 3 ? (suggestions.data?.items ?? []) : [];
  const area = target.allowArea && q.length >= 3 ? (suggestions.data?.area ?? null) : null;
  const options = [
    ...(area ? [{ key: 'area', text: area.text, area: true, choose: () => pickArea(area) }] : []),
    ...items.map((s) => ({ key: s.providerId, text: s.text, area: false, choose: () => void pick(s) })),
  ];

  function pickArea(a: Area) {
    setError(null);
    setOpen(false);
    setQuery(a.text);
    if (target.allowArea) target.onSelect({ providerId: null, text: a.text, postcode: a.postcode, city: a.city, ...a.location });
  }

  async function pick(s: Suggestion) {
    setError(null);
    setOpen(false);
    setQuery(s.text);
    try {
      if (s.location) return onSelect(toSelected(s, s.location));
      const { data } = await api.GET('/api/v1/addresses/resolve/{providerId}', { params: { path: { providerId: s.providerId } } });
      onSelect(toSelected(data!, data!.location));
    } catch {
      setError(t('customer.address.serviceDown'));
    }
  }

  function locate() {
    setError(null);
    setNearby(null);
    if (!('geolocation' in navigator)) return setError(t('customer.address.locationDenied'));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { data } = await api.GET('/api/v1/addresses/reverse', {
            params: { query: { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy } },
          });
          const selected = toSelected(data!.address, data!.address.location);
          // Far from the reading: ask before using it.
          if (data!.confirm) setNearby(selected);
          else onSelect(selected);
        } catch {
          setError(t('customer.address.locationDenied'));
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setError(t('customer.address.locationDenied'));
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  const serviceDown = suggestions.isError && isApiError(suggestions.error) && suggestions.error.status >= 500;
  const showList = open && q.length >= 3;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="relative">
        <Input
          role="combobox"
          aria-label={t('customer.address.label')}
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && options[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          size={size}
          leading={<MapPin />}
          trailing={suggestions.isFetching ? <Spinner className="size-4" /> : <Search />}
          placeholder={t(target.allowArea ? 'customer.address.placeholderArea' : 'customer.address.placeholder')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!showList || options.length === 0) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((i) => (i + 1) % options.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => (i - 1 + options.length) % options.length);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              options[active]!.choose();
            } else if (e.key === 'Escape') setOpen(false);
          }}
        />
        {showList ? (
          <ul
            id={listId}
            role="listbox"
            className="absolute inset-x-0 top-full z-40 mt-1 max-h-80 overflow-y-auto rounded-lg border border-border-subtle bg-surface p-1 shadow-e2"
          >
            {options.map((o, i) => (
              <li
                key={o.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={o.choose}
                className={cn('flex cursor-pointer items-center gap-2 rounded-md px-3 py-2.5 text-body text-ink-900', i === active && 'bg-brand-50')}
              >
                <MapPin aria-hidden className="size-4 shrink-0 text-ink-500" />
                <span className={cn(o.area && 'font-semibold')}>{o.text}</span>
                {o.area ? <span className="ml-auto shrink-0 text-caption text-ink-600">{t('customer.address.wholeArea')}</span> : null}
              </li>
            ))}
            {!suggestions.isFetching && options.length === 0 ? (
              <li className="px-3 py-2.5 text-caption text-ink-600">{serviceDown ? t('customer.address.serviceDown') : t('customer.address.noResults')}</li>
            ) : null}
          </ul>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={locate} loading={locating}>
          {!locating ? <LocateFixed /> : null}
          {locating ? t('customer.address.locating') : t('customer.address.useLocation')}
        </Button>
      </div>
      {nearby ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-info-tint p-3 text-body text-info-ink">
          <span className="flex-1">{t('customer.address.confirmNearby', { address: nearby.text })}</span>
          <Button size="sm" onClick={() => onSelect(nearby)}>
            {t('customer.address.confirm')}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-caption text-danger-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
