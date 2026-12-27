'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { useLocale, useT } from '@/i18n/client';
import { formatTime } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { TileMap } from '@/components/customer/tile-map';

export function SharePosition({ taskId }: { taskId: string }) {
  const [sharing, setSharing] = useState(false);
  const [problem, setProblem] = useState(false);
  const t = useT();
  useEffect(() => {
    if (!sharing) return;
    let stopped = false;
    let busy = false;
    const controller = new AbortController();
    const fail = () => {
      if (!stopped) {
        setProblem(true);
        setSharing(false);
      }
    };
    function sample() {
      if (stopped || busy || document.hidden) return;
      if (!navigator.geolocation) return fail();
      busy = true;
      navigator.geolocation.getCurrentPosition(
        async ({ coords, timestamp }) => {
          if (stopped) return;
          if (document.hidden) {
            busy = false;
            return;
          }
          try {
            if (coords.accuracy > 150) {
              setProblem(true);
              return;
            }
            await api.PUT('/api/v1/delivery/tasks/{taskId}/location', {
              signal: controller.signal,
              params: { path: { taskId } },
              body: { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, at: new Date(timestamp).toISOString() },
            });
            if (!stopped) setProblem(false);
          } catch (error) {
            if (isApiError(error) && [401, 403, 404].includes(error.status)) fail();
            else if (!stopped) setProblem(true);
          } finally {
            busy = false;
          }
        },
        fail,
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 },
      );
    }
    sample();
    const timer = setInterval(sample, 15000);
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [sharing, taskId]);
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-4">
      <p className="text-caption text-ink-700">{t('common.shareHint')}</p>
      <Button
        variant="outline"
        aria-pressed={sharing}
        onClick={() => {
          setProblem(false);
          setSharing(!sharing);
        }}
      >
        {t(sharing ? 'common.stopPosition' : 'common.sharePosition')}
      </Button>
      {problem ? (
        <p role="status" className="text-warning-ink">
          {t('common.gpsFailed')}
        </p>
      ) : null}
    </section>
  );
}

export function DeliveryTracking({ orderId }: { orderId: string }) {
  const t = useT(),
    locale = useLocale();
  const query = useQuery({
    queryKey: ['delivery-position', orderId],
    queryFn: async ({ signal }) => (await api.GET('/api/v1/orders/{orderId}/tracking', { signal, params: { path: { orderId } } })).data!,
    refetchInterval: 15000,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const position = query.isError ? null : query.data?.position;
  if (!position)
    return (
      <p role="status" className="text-caption text-ink-600">
        {!query.isError && query.data?.lastUpdate ? t('common.positionOld', { time: formatTime(query.data.lastUpdate, locale) }) : t('common.noPosition')}
      </p>
    );
  const label = t('common.driverPosition');
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-ink-700">
        <strong>{label}</strong>
        <span>{t('common.updatedPosition', { time: formatTime(position.at, locale) })}</span>
      </div>
      <TileMap className="h-56" label={label} selectedId={orderId} markers={[{ id: orderId, label, title: label, lat: position.lat, lng: position.lng }]} />
      {query.data?.eta ? <p className="text-body font-semibold">{t('common.estimatedArrival', { time: formatTime(query.data.eta, locale) })}</p> : null}
    </section>
  );
}
