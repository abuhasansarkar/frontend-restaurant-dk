'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Banknote, CreditCard, Lock } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { formatMoney } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { useMerchantRestaurant } from '@/lib/merchant/orders';
import { useRestaurantActions, type MerchantRestaurant } from '@/lib/merchant/restaurant';
import { useDeliveryZones, type DeliveryZone } from '@/lib/merchant/zones';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { SettingsTabs } from './settings-nav';

/** Customers within this distance see the restaurant under pickup (platform setting, backend config/discovery.ts). */
const PICKUP_BROWSE_KM = 8;

const ERRORS: Partial<Record<string, MessageKey>> = {
  NO_SERVICE_ENABLED: 'merchant.pickup.oneService',
  NO_DELIVERY_ZONE_OR_PICKUP: 'merchant.pickup.needsZone',
  ADDRESS_REQUIRED: 'merchant.zones.errors.LOCATION_REQUIRED',
};

const card = 'flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';

/** `/merchant/[rid]/settings/pickup` (M06): which services are on, and what pickup customers need to know. */
export function PickupSettings() {
  const t = useT();
  const { rid } = useMerchant();
  const restaurant = useMerchantRestaurant(rid);
  const zones = useDeliveryZones(rid);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('nav.settings')} />
      <SettingsTabs />
      {restaurant.isPending || zones.isPending ? (
        <Skeleton className="h-96 max-w-3xl rounded-lg" />
      ) : restaurant.isError || zones.isError ? (
        <ErrorState
          error={restaurant.error ?? zones.error}
          onRetry={() => {
            void restaurant.refetch();
            void zones.refetch();
          }}
          variant="page"
        />
      ) : (
        <div className="flex max-w-3xl flex-col gap-6">
          <Services restaurant={restaurant.data} zones={zones.data} />
          <PickupInfo />
          <OrderTimes restaurant={restaurant.data} />
        </div>
      )}
    </div>
  );
}

function Services({ restaurant, zones }: { restaurant: MerchantRestaurant; zones: DeliveryZone[] }) {
  const t = useT();
  const href = useHref();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const actions = useRestaurantActions(rid);
  const [busy, setBusy] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const editable = can('restaurant.write');
  const live = restaurant.status !== 'draft';
  const active = zones.filter((z) => z.active);
  const fees = active.map((z) => z.deliveryFeeOre);
  const feeText = fees.length
    ? Math.min(...fees) === Math.max(...fees)
      ? formatMoney(fees[0]!, locale)
      : `${formatMoney(Math.min(...fees), locale)}–${formatMoney(Math.max(...fees), locale)}`
    : '';

  // A live restaurant keeps at least one service, and delivery-only needs an active zone.
  const deliveryLocked = live && restaurant.deliveryEnabled && !restaurant.pickupEnabled;
  const pickupLocked = live && restaurant.pickupEnabled && (!restaurant.deliveryEnabled || active.length === 0);
  const pickupReason = !restaurant.deliveryEnabled ? 'merchant.pickup.oneService' : 'merchant.pickup.needsZone';

  async function set(service: 'delivery' | 'pickup', on: boolean) {
    setBusy(true);
    try {
      await actions.update(service === 'delivery' ? { deliveryEnabled: on } : { pickupEnabled: on });
      const name = t(service === 'delivery' ? 'merchant.pickup.delivery' : 'merchant.pickup.pickup');
      toast.success({ title: t(on ? 'merchant.pickup.savedOn' : 'merchant.pickup.savedOff', { service: name }) });
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error, ERRORS) });
    } finally {
      setBusy(false);
      setConfirmOff(false);
    }
  }

  return (
    <section aria-labelledby="services" className={card}>
      <div>
        <h2 id="services" className="text-h3 font-bold text-ink-900">
          {t('merchant.pickup.services')}
        </h2>
        <p className="text-body text-ink-600">{t('merchant.pickup.servicesNote')}</p>
      </div>
      {!editable ? (
        <p className="flex items-center gap-2 text-caption text-ink-600">
          <Lock aria-hidden className="size-4" />
          {t('merchant.pickup.readOnly')}
        </p>
      ) : null}
      <div className="flex flex-col divide-y divide-border-subtle">
        <div className="flex flex-col gap-2 pb-4">
          <Switch
            label={<span className="font-semibold">{t('merchant.pickup.delivery')}</span>}
            description={
              restaurant.deliveryEnabled && active.length
                ? `${t('merchant.pickup.activeZones', { count: active.length })} · ${feeText}`
                : t('merchant.pickup.deliveryBody')
            }
            checked={restaurant.deliveryEnabled}
            disabled={!editable || busy || deliveryLocked}
            onCheckedChange={(on) => (on ? void set('delivery', true) : setConfirmOff(true))}
          />
          {editable && deliveryLocked ? <p className="text-caption text-ink-600">{t('merchant.pickup.oneService')}</p> : null}
          {restaurant.deliveryEnabled && active.length === 0 ? <Alert tone="warning" title={t('merchant.pickup.noZones')} /> : null}
          <Link
            className="self-start text-body font-semibold text-brand-800 underline-offset-4 hover:underline"
            href={href(`/merchant/${rid}/settings/delivery-zones`)}
          >
            {t('merchant.pickup.manageZones')}
          </Link>
        </div>
        <div className="flex flex-col gap-2 pt-4">
          <Switch
            label={<span className="font-semibold">{t('merchant.pickup.pickup')}</span>}
            description={t('merchant.pickup.pickupBody', { km: PICKUP_BROWSE_KM })}
            checked={restaurant.pickupEnabled}
            disabled={!editable || busy || pickupLocked}
            onCheckedChange={(on) => void set('pickup', on)}
          />
          {editable && pickupLocked ? <p className="text-caption text-ink-600">{t(pickupReason)}</p> : null}
        </div>
      </div>

      <Dialog open={confirmOff} onOpenChange={setConfirmOff}>
        <DialogContent
          size="sm"
          title={t('merchant.pickup.deliveryOffTitle')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy} onClick={() => void set('delivery', false)}>
                {t('merchant.pickup.deliveryOffConfirm')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.pickup.deliveryOffBody')}</p>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function PickupInfo() {
  const t = useT();
  return (
    <section aria-labelledby="pickup-payment" className={card}>
      <div>
        <h2 id="pickup-payment" className="text-h3 font-bold text-ink-900">
          {t('merchant.pickup.payment')}
        </h2>
        <p className="text-body text-ink-600">{t('merchant.pickup.paymentNote')}</p>
      </div>
      <ul className="flex flex-wrap gap-3">
        <li className="inline-flex items-center gap-2 rounded-md bg-surface-sunken px-3 py-2 text-body text-ink-900">
          <Banknote aria-hidden className="size-5 text-ink-600" />
          {t('merchant.pickup.cash')}
        </li>
        <li className="inline-flex items-center gap-2 rounded-md bg-surface-sunken px-3 py-2 text-body text-ink-900">
          <CreditCard aria-hidden className="size-5 text-ink-600" />
          {t('merchant.pickup.card')}
        </li>
      </ul>
    </section>
  );
}

function OrderTimes({ restaurant }: { restaurant: MerchantRestaurant }) {
  const t = useT();
  const href = useHref();
  const { rid } = useMerchant();
  return (
    <section aria-labelledby="order-times" className={card}>
      <h2 id="order-times" className="text-h3 font-bold text-ink-900">
        {t('merchant.pickup.orderTimes')}
      </h2>
      <dl className="grid gap-x-6 gap-y-2 text-body sm:grid-cols-[auto_1fr]">
        <dt className="text-ink-600">{t('merchant.hours.lastOrder')}</dt>
        <dd className="text-ink-900">
          {restaurant.lastOrderMinutes ? t('merchant.hours.beforeClosing', { minutes: restaurant.lastOrderMinutes }) : t('merchant.hours.untilClosing')}
        </dd>
        <dt className="text-ink-600">{t('merchant.pickup.scheduledWhenPaused')}</dt>
        <dd className="text-ink-900">{t(restaurant.acceptScheduledWhenPaused ? 'merchant.pickup.yes' : 'merchant.pickup.no')}</dd>
      </dl>
      <Link className="self-start text-body font-semibold text-brand-800 underline-offset-4 hover:underline" href={href(`/merchant/${rid}/settings/hours`)}>
        {t('merchant.pickup.editHours')}
      </Link>
    </section>
  );
}
