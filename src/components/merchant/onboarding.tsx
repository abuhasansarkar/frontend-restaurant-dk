'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleX, PartyPopper, Rocket } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { SESSION_KEY } from '@/lib/auth/session';
import { cn } from '@/lib/cn';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { useMerchantRestaurant } from '@/lib/merchant/orders';
import { CHECKLIST, goLive, refreshOnboarding, unknownBlockers, useGoLiveCheck } from '@/lib/merchant/onboarding';
import { translateDynamic } from '@/i18n/translate';
import { useHref, useT } from '@/i18n/client';

const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';

/** `/merchant/onboarding/[rid]` (M01): what is missing before the restaurant can go live. */
export function GoLivePage() {
  const t = useT();
  const href = useHref();
  const queryClient = useQueryClient();
  const { rid, can } = useMerchant();
  const check = useGoLiveCheck(rid);
  const restaurant = useMerchantRestaurant(rid);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  async function launch() {
    setBusy(true);
    try {
      await goLive(rid);
      toast.success({ title: t('merchant.golive.done') });
      setConfirm(false);
      refreshOnboarding(queryClient, rid);
      void queryClient.invalidateQueries({ queryKey: SESSION_KEY });
    } catch (e) {
      toast.error({ title: merchantErrorMessage(t, e, { GO_LIVE_BLOCKED: 'merchant.golive.blocked' }) });
      void check.refetch();
    } finally {
      setBusy(false);
    }
  }

  const name = restaurant.data?.name ?? '';
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader className="mb-0" title={t('merchant.golive.title')} description={name} />
      {check.isPending ? (
        <Skeleton className="h-80 rounded-lg" />
      ) : check.isError ? (
        <ErrorState error={check.error} onRetry={() => void check.refetch()} className={card} />
      ) : check.data.status !== 'draft' ? (
        <div className={cn(card, 'flex flex-col items-start gap-3')}>
          <div className="flex items-center gap-3">
            <PartyPopper aria-hidden className="size-6 text-success-ink" />
            <p className="text-h3 font-bold text-ink-900">{t('merchant.golive.isLive')}</p>
            <StatusChip domain="restaurant" value={check.data.status} size="sm" />
          </div>
          <Button asChild variant="outline">
            <Link href={href(`/merchant/${rid}`)}>{t('merchant.golive.toDashboard')}</Link>
          </Button>
        </div>
      ) : (
        <Checklist blockers={check.data.blockers} canGoLive={check.data.canGoLive} canEdit={can('restaurant.write')} onLaunch={() => setConfirm(true)} />
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent
          size="sm"
          title={t('merchant.golive.confirmTitle', { name })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button loading={busy} onClick={() => void launch()}>
                {t('merchant.golive.launch')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.golive.confirmBody')}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Checklist({ blockers, canGoLive, canEdit, onLaunch }: { blockers: string[]; canGoLive: boolean; canEdit: boolean; onLaunch: () => void }) {
  const t = useT();
  const href = useHref();
  const { rid } = useMerchant();
  const rows = CHECKLIST.map((r) => ({ ...r, missing: r.codes.filter((c) => blockers.includes(c)) }));
  const extra = unknownBlockers(blockers);
  const total = rows.length + extra.length;
  const done = rows.filter((r) => r.missing.length === 0).length;
  return (
    <div className={cn(card, 'flex flex-col gap-5')}>
      <div className="flex flex-col gap-2">
        <p className="tnum font-semibold text-ink-900">{t('merchant.golive.progress', { done, total })}</p>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-label={t('merchant.golive.title')}
          className="h-2 overflow-hidden rounded-full bg-surface-sunken"
        >
          <div className="h-full rounded-full bg-brand-600" style={{ width: `${(done / total) * 100}%` }} />
        </div>
      </div>
      <ul className="divide-y divide-border-subtle">
        {rows.map((r) => {
          const ok = r.missing.length === 0;
          return (
            <li key={r.id} className="flex items-center justify-between gap-3 py-3">
              <div className="flex items-start gap-3">
                {ok ? (
                  <CircleCheck aria-label={t('merchant.golive.ok')} className="mt-0.5 size-5 shrink-0 text-success-ink" />
                ) : (
                  <CircleX aria-label={t('merchant.golive.missing')} className="mt-0.5 size-5 shrink-0 text-danger-ink" />
                )}
                <div>
                  <p className={cn('text-body', ok ? 'text-ink-800' : 'font-semibold text-ink-900')}>{t(r.label)}</p>
                  {r.missing.map((c) => (
                    <p key={c} className="text-caption text-ink-600">
                      {translateDynamic(t, `merchant.golive.blockers.${c}`, c)}
                    </p>
                  ))}
                </div>
              </div>
              {r.href && r.action && canEdit ? (
                <Button asChild size="sm" variant={ok ? 'ghost' : 'outline'}>
                  <Link href={href(`/merchant/${rid}${r.href}`)}>{t(r.action)}</Link>
                </Button>
              ) : null}
            </li>
          );
        })}
        {extra.map((c) => (
          <li key={c} className="flex items-start gap-3 py-3">
            <CircleX aria-label={t('merchant.golive.missing')} className="mt-0.5 size-5 shrink-0 text-danger-ink" />
            <p className="font-semibold text-ink-900">{translateDynamic(t, `merchant.golive.blockers.${c}`, c)}</p>
          </li>
        ))}
      </ul>
      {blockers.includes('MERCHANT_NOT_VERIFIED') ? <Alert tone="info">{t('merchant.golive.waitApproval')}</Alert> : null}
      <Button size="lg" className="self-start" disabled={!canGoLive || !canEdit} onClick={onLaunch}>
        <Rocket aria-hidden className="size-5" />
        {t('merchant.golive.launch')}
      </Button>
      {!canGoLive ? <p className="text-caption text-ink-600">{t('merchant.golive.disabledHint')}</p> : null}
    </div>
  );
}
