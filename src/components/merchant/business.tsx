'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Bell, Building2, MessageSquare, Play, Printer, Volume2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { LanguageSwitch } from '@/components/shell/language-switch';
import { cn } from '@/lib/cn';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { useNotificationPreferences, useSetNotificationPreference, type NotificationPreferences } from '@/lib/notification-preferences';
import { testChime, useSoundSetting } from '@/lib/merchant/alarm';
import { useAutoPrint, useVolume } from '@/lib/merchant/device-settings';
import { useMyApplication } from '@/lib/merchant/onboarding';
import { useMerchantMe } from '@/lib/merchant/staff';
import { PushToggle } from '@/components/shell/push-toggle';
import { useHref, useT } from '@/i18n/client';
import { CreateRestaurant } from './apply';
import { SettingsTabs } from './settings-nav';

const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';

// ---- Business details (owner) ----------------------------------------------------------------

/** `/merchant/[rid]/settings/business` (M20): the company behind the restaurants (owner). */
export function BusinessPage() {
  const t = useT();
  const href = useHref();
  const me = useMerchantMe();
  const app = useMyApplication();
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('nav.settings')} />
      <SettingsTabs />
      {me.isPending || app.isPending ? (
        <Skeleton className="h-64 rounded-lg" />
      ) : me.isError ? (
        <ErrorState error={me.error} onRetry={() => void me.refetch()} className={card} />
      ) : (
        <>
          <section aria-labelledby="company" className={cn(card, 'flex flex-col gap-4')}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Building2 aria-hidden className="mt-1 size-6 text-ink-600" />
                <div>
                  <h2 id="company" className="text-h3 font-bold text-ink-900">
                    {me.data.merchant.name}
                  </h2>
                  <p className="text-body text-ink-700">{app.data ? `CVR ${app.data.merchant.cvr}` : t('merchant.business.noCvr')}</p>
                </div>
              </div>
              <StatusChip domain="merchant" value={me.data.merchant.status} size="sm" />
            </div>
            {app.data && !app.data.merchant.cvrVerified ? <p className="text-caption text-ink-600">{t('merchant.apply.cvrManual')}</p> : null}
            <p className="text-body text-ink-800">{t('merchant.business.readOnly')}</p>
            <Alert tone="info" title={t('merchant.business.gapsTitle')}>
              {t('merchant.business.gapsBody')}
            </Alert>
          </section>

          <section aria-labelledby="restaurants" className={cn(card, 'flex flex-col gap-3')}>
            <h2 id="restaurants" className="text-h3 font-bold text-ink-900">
              {t('merchant.business.restaurants')}
            </h2>
            <ul className="divide-y divide-border-subtle">
              {me.data.restaurants.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                  <span className="font-semibold text-ink-900">{r.name}</span>
                  <span className="flex items-center gap-3">
                    <StatusChip domain="restaurant" value={r.status} size="sm" />
                    {r.status === 'draft' ? (
                      <Button asChild size="sm" variant="outline">
                        <Link href={href(`/merchant/onboarding/${r.id}`)}>{t('merchant.business.prepare')}</Link>
                      </Button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            {me.data.merchant.status === 'verified' ? (
              adding ? (
                <CreateRestaurant className="shadow-none" />
              ) : (
                <Button variant="outline" className="self-start" onClick={() => setAdding(true)}>
                  {t('merchant.business.addRestaurant')}
                </Button>
              )
            ) : null}
          </section>

          {app.data?.posDevices.length ? (
            <section aria-labelledby="terminals" className={cn(card, 'flex flex-col gap-3')}>
              <h2 id="terminals" className="text-h3 font-bold text-ink-900">
                {t('merchant.apply.terminals')}
              </h2>
              <ul className="flex flex-col gap-2">
                {app.data.posDevices.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3">
                    <span className="tnum text-body text-ink-900">{d.serialNo}</span>
                    <StatusChip domain="posDevice" value={d.status} size="sm" />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

// ---- My notifications (every staff member, this device) -----------------------------------------

/** `/merchant/[rid]/settings/notifications` (M20): alerts on this device. */
export function NotificationsPage() {
  const t = useT();
  const { can } = useMerchant();
  const [soundOn, setSoundOn] = useSoundSetting();
  const [volume, setVolume] = useVolume();
  const [autoPrint, setAutoPrint] = useAutoPrint();

  async function test() {
    const ok = await testChime();
    if (!ok) toast.error({ title: t('merchant.notify.testBlocked') });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('nav.settings')} />
      <SettingsTabs />
      <p className="text-body text-ink-700">{t('merchant.notify.intro')}</p>

      <section aria-labelledby="sound" className={cn(card, 'flex flex-col gap-4')}>
        <h2 id="sound" className="flex items-center gap-2 text-h3 font-bold text-ink-900">
          <Volume2 aria-hidden className="size-5 text-ink-600" />
          {t('merchant.notify.sound')}
        </h2>
        <Switch label={t('merchant.notify.soundOn')} description={t('merchant.notify.soundOnBody')} checked={soundOn} onCheckedChange={setSoundOn} />
        <div className="flex flex-wrap items-center gap-4">
          <label htmlFor="volume" className="text-body font-semibold text-ink-900">
            {t('merchant.notify.volume')}
          </label>
          <input
            id="volume"
            type="range"
            min={0}
            max={100}
            step={10}
            value={volume}
            disabled={!soundOn}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-valuetext={`${volume} %`}
            className="w-48 accent-brand-700"
          />
          <span className="tnum w-12 text-body text-ink-700">{volume} %</span>
          <Button variant="outline" size="sm" disabled={!soundOn} onClick={() => void test()}>
            <Play aria-hidden className="size-4" />
            {t('merchant.notify.test')}
          </Button>
        </div>
      </section>

      {can('order.accept') ? (
        <section aria-labelledby="printing" className={cn(card, 'flex flex-col gap-4')}>
          <h2 id="printing" className="flex items-center gap-2 text-h3 font-bold text-ink-900">
            <Printer aria-hidden className="size-5 text-ink-600" />
            {t('merchant.notify.printing')}
          </h2>
          <Switch label={t('merchant.notify.autoPrint')} description={t('merchant.notify.autoPrintBody')} checked={autoPrint} onCheckedChange={setAutoPrint} />
        </section>
      ) : null}

      <PushSection />
      <AccountAlerts manager={can('order.reject')} />

      <section aria-labelledby="language" className={cn(card, 'flex flex-col gap-3')}>
        <h2 id="language" className="text-h3 font-bold text-ink-900">
          {t('merchant.notify.language')}
        </h2>
        <p className="text-body text-ink-700">{t('merchant.notify.languageBody')}</p>
        <div className="self-start">
          <LanguageSwitch />
        </div>
      </section>
    </div>
  );
}

/** Account-wide alert choices (M20): stored on the server, so they follow the person to every device. */
function AccountAlerts({ manager }: { manager: boolean }) {
  const t = useT();
  const prefs = useNotificationPreferences();
  const save = useSetNotificationPreference();

  function set(patch: Partial<NotificationPreferences>) {
    save.mutate(patch, {
      onSuccess: () => toast.success({ title: t('merchant.notify.saved') }),
      onError: (e) => toast.error({ title: merchantErrorMessage(t, e) }),
    });
  }

  return (
    <section aria-labelledby="account-alerts" className={cn(card, 'flex flex-col gap-4')}>
      <div>
        <h2 id="account-alerts" className="flex items-center gap-2 text-h3 font-bold text-ink-900">
          <MessageSquare aria-hidden className="size-5 text-ink-600" />
          {t('merchant.notify.accountTitle')}
        </h2>
        <p className="text-body text-ink-700">{t('merchant.notify.accountBody')}</p>
      </div>
      {prefs.isPending ? (
        <Skeleton className="h-20 rounded-md" />
      ) : prefs.isError ? (
        <ErrorState error={prefs.error} onRetry={() => void prefs.refetch()} />
      ) : (
        <>
          <Switch
            label={t('merchant.notify.newOrderPush')}
            description={t('merchant.notify.newOrderPushBody')}
            checked={prefs.data.newOrderPush}
            onCheckedChange={(v) => set({ newOrderPush: v })}
          />
          {manager ? (
            <Switch
              label={t('merchant.notify.smsTitle')}
              description={t('merchant.notify.smsBody')}
              checked={prefs.data.escalationSms}
              onCheckedChange={(v) => set({ escalationSms: v })}
            />
          ) : null}
        </>
      )}
    </section>
  );
}

/** Web Push for this browser (F18 §8): new orders, and failed deliveries for managers, even with the tab closed. */
function PushSection() {
  const t = useT();
  return (
    <section aria-labelledby="push" className={cn(card, 'flex flex-col gap-3')}>
      <h2 id="push" className="flex items-center gap-2 text-h3 font-bold text-ink-900">
        <Bell aria-hidden className="size-5 text-ink-600" />
        {t('merchant.notify.push')}
      </h2>
      <PushToggle description="push.merchantBody" />
    </section>
  );
}
