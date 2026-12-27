'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Circle, ExternalLink, RefreshCw } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { useMerchant } from '@/components/shell/merchant-area';
import { api, type Schemas } from '@/lib/api/client';
import { formatDate, formatTime } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import type { StatusTone } from '@/lib/status';
import { useLocale, useT } from '@/i18n/client';
import { PaymentsFrame } from './payments';

type Account = Schemas['PaymentAccount'];

const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';

export const paymentAccountKey = (rid: string) => ['merchant', rid, 'payment-account'] as const;

/** The restaurant's online-payment account (F25); also tells the payments tabs whether to show M18. */
export function usePaymentAccount(rid: string, enabled = true) {
  return useQuery({
    queryKey: paymentAccountKey(rid),
    enabled,
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/payment-account', { params: { path: { restaurantId: rid } } })).data!,
    staleTime: 60_000,
  });
}

const STATUS_TONE: Record<Account['status'], StatusTone> = { pending: 'progress', enabled: 'success', restricted: 'danger', disabled: 'neutral' };

const ONBOARDING_ERRORS = {
  ONLINE_PAYMENT_UNAVAILABLE: 'merchant.paymentAccount.errors.unavailable',
  PAYMENT_PROVIDER_ERROR: 'merchant.paymentAccount.errors.provider',
} as const;

/** `/merchant/[rid]/payments/account` (M18): connect the restaurant's own account at the payment provider. */
export function PaymentAccountPage() {
  return (
    <PaymentsFrame>
      <AccountPanel />
    </PaymentsFrame>
  );
}

function AccountPanel() {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const returned = useSearchParams().get('onboarding') === 'return';
  const query = usePaymentAccount(rid);
  const [opening, setOpening] = useState(false);

  async function onboard() {
    setOpening(true);
    try {
      const { data } = await api.POST('/api/v1/merchant/restaurants/{restaurantId}/payment-account/onboarding-link', {
        params: { path: { restaurantId: rid } },
      });
      // The provider's hosted pages do the identity and bank checks; they send the owner back here.
      window.location.assign(data!.url);
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error, ONBOARDING_ERRORS) });
      setOpening(false);
    }
  }

  if (query.isPending) return <Skeleton className="h-56 w-full" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;

  const { account, provider, platformEnabled, available } = query.data;

  if (!platformEnabled || !provider) {
    return (
      <Alert tone="info" title={t('merchant.paymentAccount.offTitle')}>
        {t('merchant.paymentAccount.offBody')}
      </Alert>
    );
  }

  const steps = [
    { done: Boolean(account), label: t('merchant.paymentAccount.stepCreated') },
    { done: Boolean(account?.chargesEnabled), label: t('merchant.paymentAccount.stepCharges') },
    { done: Boolean(account?.payoutsEnabled), label: t('merchant.paymentAccount.stepPayouts') },
  ];

  return (
    <div className="flex flex-col gap-4">
      {!query.data.live ? <Alert tone="warning">{t('common.sandboxPayments')}</Alert> : null}
      {returned ? (
        <Alert tone="info" title={t('merchant.paymentAccount.returnedTitle')}>
          {t('merchant.paymentAccount.returnedBody')}
        </Alert>
      ) : null}

      {account?.status === 'restricted' ? (
        <Alert tone="danger" title={t('merchant.paymentAccount.restrictedTitle')}>
          {t('merchant.paymentAccount.restrictedBody')}
        </Alert>
      ) : null}

      <section className={card} aria-labelledby="payment-account-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="payment-account-title" className="text-h3 font-semibold">
              {t('merchant.paymentAccount.title')}
            </h2>
            <p className="mt-1 text-body text-ink-600">{t('merchant.paymentAccount.intro')}</p>
          </div>
          {account ? (
            <Badge tone={STATUS_TONE[account.status]}>{t(`merchant.paymentAccount.status.${account.status}`)}</Badge>
          ) : (
            <Badge tone="neutral">{t('merchant.paymentAccount.status.none')}</Badge>
          )}
        </div>

        <ol className="mt-5 flex flex-col gap-3" aria-label={t('merchant.paymentAccount.steps')}>
          {steps.map((step) => (
            <li key={step.label} className="flex items-center gap-3 text-body">
              {step.done ? (
                <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success-ink" />
              ) : (
                <Circle aria-hidden className="size-5 shrink-0 text-ink-600" />
              )}
              <span>{step.label}</span>
              <span className="sr-only">{step.done ? t('merchant.paymentAccount.done') : t('merchant.paymentAccount.notDone')}</span>
            </li>
          ))}
        </ol>

        {available && query.data.live ? (
          <Alert tone="success" className="mt-5" title={t('merchant.paymentAccount.liveTitle')}>
            {t('merchant.paymentAccount.liveBody')}
          </Alert>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {!account || !account.chargesEnabled || !account.payoutsEnabled ? (
            <Button loading={opening} onClick={() => void onboard()}>
              <ExternalLink aria-hidden className="size-4" />
              {account ? t('merchant.paymentAccount.continue') : t('merchant.paymentAccount.connect')}
            </Button>
          ) : null}
          <Button variant="outline" loading={query.isRefetching} onClick={() => void query.refetch()}>
            <RefreshCw aria-hidden className="size-4" />
            {t('merchant.paymentAccount.refresh')}
          </Button>
          {account ? (
            <p className="text-caption text-ink-600">
              {t('merchant.paymentAccount.updated', { date: formatDate(account.updatedAt, locale), time: formatTime(account.updatedAt, locale) })}
            </p>
          ) : null}
        </div>
      </section>

      <p className="text-caption text-ink-600">{t('merchant.paymentAccount.noShare')}</p>
    </div>
  );
}
