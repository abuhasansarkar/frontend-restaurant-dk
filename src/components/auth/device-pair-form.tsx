'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { MonitorSmartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { api, type Schemas } from '@/lib/api/client';
import { authErrorView } from '@/lib/auth/errors';
import { staffRestaurants, useSession, useSetSession } from '@/lib/auth/session';
import { useHref, useT } from '@/i18n/client';
import { OtpInput } from './otp-input';

const CODE_LENGTH = 8;

function DarkCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full max-w-xl rounded-xl border border-white/10 bg-kds-surface p-6 text-center sm:p-10">
      <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-kds-accent/15 text-kds-accent">
        <MonitorSmartphone aria-hidden className="size-7" />
      </span>
      {children}
    </div>
  );
}

/** `/device/pair` — pair a shared kitchen screen with a code from M14 (AU06). */
export function DevicePairForm() {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const session = useSession();
  const setSession = useSetSession();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const paired = session.data?.user.kind === 'device' ? staffRestaurants(session.data)[0] : undefined;

  async function pair(value: string) {
    if (busy) return;
    if (value.length !== CODE_LENGTH) {
      setError(t('auth.errors.codeLength', { n: CODE_LENGTH }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.POST('/api/v1/auth/device/pair', { body: { code: value } });
      const next = data as Schemas['Session'];
      setSession(next);
      const restaurant = staffRestaurants(next)[0];
      // Best effort: keep the screen awake and fullscreen on the kitchen display.
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
      router.replace(href(restaurant ? `/kitchen/${restaurant.id}` : '/'));
    } catch (err) {
      setError(authErrorView(t, err).message);
      setCode('');
      setBusy(false);
    }
  }

  if (session.isPending) {
    return (
      <DarkCard>
        <Skeleton className="mx-auto h-16 w-full max-w-sm bg-white/10" />
      </DarkCard>
    );
  }

  if (paired) {
    return (
      <DarkCard>
        <h1 className="text-h2 font-bold">{t('auth.device.title')}</h1>
        <p className="mt-2 text-body-lg text-kds-muted">{t('auth.device.alreadyPaired', { restaurant: paired.name })}</p>
        <Button size="xl" className="mt-8 bg-kds-accent text-kds-bg hover:bg-kds-accent/90" onClick={() => router.replace(href(`/kitchen/${paired.id}`))}>
          {t('auth.device.goToKitchen')}
        </Button>
      </DarkCard>
    );
  }

  return (
    <DarkCard>
      <h1 className="text-h2 font-bold">{t('auth.device.title')}</h1>
      <p id="pair-help" className="mt-2 text-body-lg text-kds-muted">
        {t('auth.device.intro')}
      </p>
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          void pair(code);
        }}
        className="mt-8 flex flex-col items-center gap-6"
      >
        <span id="pair-label" className="sr-only">
          {t('auth.codeLabel')}
        </span>
        <OtpInput
          value={code}
          onChange={setCode}
          onComplete={pair}
          length={CODE_LENGTH}
          mode="alphanumeric"
          size="xl"
          tone="dark"
          labelledBy="pair-label"
          describedBy="pair-help"
          invalid={!!error}
          disabled={busy}
          autoFocus
        />
        {error ? (
          <p role="alert" className="text-body font-semibold text-kds-danger">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="xl" loading={busy} className="min-w-56 bg-kds-accent text-kds-bg hover:bg-kds-accent/90">
          {t('auth.device.submit')}
        </Button>
        <p className="text-caption text-kds-muted">{t('auth.device.expiresHint')}</p>
      </form>
    </DarkCard>
  );
}
