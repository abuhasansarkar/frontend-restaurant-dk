'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { useMerchant } from '@/components/shell/merchant-area';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { useCompletedOrders, useMerchantOrder, type MerchantOrder } from '@/lib/merchant/orders';
import { presetRange } from '@/lib/merchant/reports';
import { useHref, useLocale, useT } from '@/i18n/client';
import { PaymentsFrame } from './payments';

const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';
const PRESETS = ['last7', 'last30', 'thisMonth', 'lastMonth'] as const;
type Preset = (typeof PRESETS)[number];
/** At most this many pages (50 orders each) are read for one period. */
const MAX_PAGES = 20;

const isRefunded = (o: MerchantOrder) => (o.payment?.amountRefundedOre ?? 0) > 0;

/**
 * `/merchant/[rid]/payments/refunds` (P07 list). The API has no refund list: the page reads the
 * finished orders of the period and keeps those with a refund; the reasons come from the order.
 */
export function RefundsPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid } = useMerchant();
  const [preset, setPreset] = useState<Preset>('last30');
  const [open, setOpen] = useState<MerchantOrder | null>(null);
  const range = presetRange(preset);
  const orders = useCompletedOrders(rid, range.from, range.to, {}, 'report');
  const pages = orders.data?.pages.length ?? 0;
  const capped = pages >= MAX_PAGES && orders.hasNextPage;

  // Read the whole period (bounded), so the totals are complete.
  useEffect(() => {
    if (orders.hasNextPage && !orders.isFetchingNextPage && pages < MAX_PAGES) void orders.fetchNextPage();
  }, [orders, pages]);

  const refunds = (orders.data?.pages.flatMap((p) => p.items) ?? []).filter(isRefunded) as MerchantOrder[];
  const total = refunds.reduce((n, o) => n + (o.payment?.amountRefundedOre ?? 0), 0);
  const loading = orders.isPending || (orders.hasNextPage && !capped);

  return (
    <PaymentsFrame>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label={t('merchant.refunds.period')} className="w-56">
            <NativeSelect value={preset} onChange={(e) => setPreset(e.target.value as Preset)}>
              {PRESETS.map((p) => (
                <option key={p} value={p}>
                  {t(`merchant.reports.periods.${p}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {!loading && refunds.length > 0 ? (
            <p className="tnum text-body text-ink-800">{t('merchant.refunds.total', { count: refunds.length, amount: formatMoney(total, locale) })}</p>
          ) : null}
        </div>
        <p className="text-caption text-ink-600">{t('merchant.refunds.intro')}</p>
        {capped ? <Alert tone="warning" title={t('merchant.refunds.capped', { count: MAX_PAGES * 50 })} /> : null}

        {orders.isError ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} className={card} />
        ) : loading ? (
          <Skeleton className="h-48 rounded-lg" />
        ) : refunds.length === 0 ? (
          <EmptyState icon={<Undo2 />} title={t('merchant.refunds.emptyTitle')} body={t('merchant.refunds.emptyBody')} className={card} />
        ) : (
          <div className={cn(card, 'overflow-x-auto p-0')}>
            <table className="w-full min-w-[40rem] text-left text-body">
              <thead className="text-caption text-ink-600">
                <tr className="border-b border-border-subtle">
                  <th scope="col" className="px-5 py-3 font-semibold">
                    {t('merchant.refunds.date')}
                  </th>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    {t('merchant.refunds.order')}
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    {t('merchant.refunds.paid')}
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    {t('merchant.refunds.refunded')}
                  </th>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    {t('merchant.refunds.status')}
                  </th>
                  <th scope="col" className="px-5 py-3">
                    <span className="sr-only">{t('merchant.refunds.details')}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {refunds.map((o) => (
                  <tr key={o.id}>
                    <td className="tnum px-5 py-3 text-ink-800">{formatDate(o.createdAt, locale)}</td>
                    <td className="px-5 py-3">
                      <Link href={href(`/merchant/${rid}/orders/${o.id}`)} className="tnum font-semibold text-ink-900 underline-offset-4 hover:underline">
                        {o.orderNumber}
                      </Link>
                    </td>
                    <td className="tnum px-5 py-3 text-right text-ink-800">{formatMoney(o.payment?.amountPaidOre ?? 0, locale)}</td>
                    <td className="tnum px-5 py-3 text-right font-semibold text-ink-900">{formatMoney(o.payment?.amountRefundedOre ?? 0, locale)}</td>
                    <td className="px-5 py-3">{o.payment ? <StatusChip domain="payment" value={o.payment.status} size="sm" /> : null}</td>
                    <td className="px-5 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => setOpen(o)} aria-label={t('merchant.refunds.detailsFor', { number: o.orderNumber })}>
                        {t('merchant.refunds.details')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        {open ? <RefundSheet order={open} /> : null}
      </Sheet>
    </PaymentsFrame>
  );
}

function RefundSheet({ order }: { order: MerchantOrder }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const detail = useMerchantOrder(rid, order.id);
  return (
    <SheetContent title={t('merchant.refunds.sheetTitle', { number: order.orderNumber })}>
      {detail.isPending ? (
        <Skeleton className="h-32 rounded-lg" />
      ) : detail.isError ? (
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      ) : (
        <ul className="flex flex-col gap-3">
          {detail.data.refunds.map((r) => (
            <li key={r.id} className="rounded-md border border-border-subtle p-3">
              <p className="tnum flex justify-between gap-2 font-semibold text-ink-900">
                <span>{formatMoney(r.amountOre, locale)}</span>
                <span className="text-caption font-normal text-ink-600">{formatDateTime(r.createdAt, locale)}</span>
              </p>
              <p className="text-body text-ink-800">{r.reason}</p>
              <p className="text-caption text-ink-600">{t('merchant.refunds.offline')}</p>
            </li>
          ))}
        </ul>
      )}
    </SheetContent>
  );
}
