'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileText } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { api } from '@/lib/api/client';
import { formatDate, formatMoney, formatNumber } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { reportDay } from '@/lib/merchant/orders';
import { addDays, downloadFile, type PaymentsSummary, type Statement, type StatementList } from '@/lib/merchant/reports';
import { useHref, useLocale, useT } from '@/i18n/client';
import { LinkTabs, type LinkTab } from './link-tabs';
import { usePaymentAccount } from './payment-account';

const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';
const path = (rid: string) => ({ path: { restaurantId: rid } });

/** The current month and the 11 before it, as YYYY-MM. */
function recentMonths(today: string) {
  const out: string[] = [];
  let [y, m] = today.split('-').map(Number) as [number, number];
  for (let i = 0; i < 12; i++) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

const monthRange = (month: string, today: string) => {
  const from = `${month}-01`;
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = addDays(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`, -1);
  return { from, to: last < today ? last : today };
};

const monthName = (month: string, locale: 'da' | 'en') =>
  new Intl.DateTimeFormat(locale === 'da' ? 'da-DK' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-15T12:00:00Z`));

const PAYMENT_PAGES: readonly LinkTab[] = [
  { slug: '', label: 'merchant.payments.overview', permission: 'report.read' },
  { slug: '/statements', label: 'merchant.payments.statements', permission: 'report.export' },
  { slug: '/terminal', label: 'merchant.terminal.tab', permission: 'terminal.reconcile' },
  { slug: '/refunds', label: 'merchant.refunds.tab', permission: 'report.read' },
];
const ACCOUNT_PAGE: LinkTab = { slug: '/account', label: 'merchant.paymentAccount.tab', permission: 'payment.account.manage' };

/** Header and tabs shared by the payments pages (M17, M18, P06, P07). */
export function PaymentsFrame({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { rid, can } = useMerchant();
  // M18 only once the platform has online payments switched on (F25).
  const account = usePaymentAccount(rid, can('payment.account.manage'));
  const pages = account.data?.platformEnabled && account.data.provider ? [...PAYMENT_PAGES, ACCOUNT_PAGE] : PAYMENT_PAGES;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('merchant.payments.title')} description={t('merchant.payments.intro')} />
      <LinkTabs root="/payments" pages={pages} label={t('merchant.payments.title')} />
      {children}
    </div>
  );
}

/** `/merchant/[rid]/payments` (M17): money in and fees (0 % commission). */
export function PaymentsPage() {
  return (
    <PaymentsFrame>
      <Overview />
    </PaymentsFrame>
  );
}

/** `/merchant/[rid]/payments/statements` (M17): monthly statements (owner). */
export function StatementsPage() {
  return (
    <PaymentsFrame>
      <Statements />
    </PaymentsFrame>
  );
}

function Overview() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid } = useMerchant();
  const today = reportDay(0);
  const months = useMemo(() => recentMonths(today), [today]);
  const [month, setMonth] = useState(months[0]!);
  const range = monthRange(month, today);
  const [exporting, setExporting] = useState(false);
  const summary = useQuery({
    queryKey: ['merchant', rid, 'payments', range.from, range.to],
    queryFn: async () =>
      (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/payments/summary', { params: { ...path(rid), query: range } }))
        .data as unknown as PaymentsSummary,
  });

  async function exportCsv() {
    setExporting(true);
    try {
      await downloadFile('/api/v1/merchant/restaurants/{restaurantId}/payments/export', { ...path(rid), query: range }, `betalinger-${month}.csv`);
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error) });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field label={t('merchant.payments.month')} className="w-56">
          <NativeSelect value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthName(m, locale)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button variant="outline" loading={exporting} onClick={() => void exportCsv()}>
          <Download aria-hidden className="size-4" />
          {t('merchant.payments.export')}
        </Button>
      </div>
      {summary.isPending ? (
        <Skeleton className="h-64 rounded-lg" />
      ) : summary.isError ? (
        <ErrorState error={summary.error} onRetry={() => void summary.refetch()} className={card} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            <StatCard label={t('merchant.payments.paid')} value={formatMoney(summary.data.paidOre, locale)} />
            <StatCard label={t('merchant.payments.cash')} value={formatMoney(summary.data.collected.cashOre, locale)} />
            <StatCard label={t('merchant.payments.terminal')} value={formatMoney(summary.data.collected.terminalOre, locale)} />
            <StatCard label={t('merchant.payments.outstanding')} value={formatMoney(summary.data.outstandingOre, locale)} />
            <StatCard label={t('merchant.payments.uncollected')} value={formatMoney(summary.data.uncollectedOre, locale)} />
            <StatCard label={t('merchant.payments.refunded')} value={formatMoney(summary.data.refundedOre, locale)} />
          </div>
          {summary.data.outstandingOre > 0 || summary.data.uncollectedOre > 0 ? (
            <Alert tone="warning" title={t('merchant.payments.openTitle', { count: summary.data.byStatus.unpaid?.count ?? 0 })}>
              <Link className="font-semibold text-brand-800 underline" href={href(`/merchant/${rid}/orders/history`)}>
                {t('merchant.payments.openLink')}
              </Link>
            </Alert>
          ) : null}
          {summary.data.needsReview > 0 ? <Alert tone="warning" title={t('merchant.payments.needsReview', { count: summary.data.needsReview })} /> : null}
          <section className={card} aria-labelledby="fees">
            <h2 id="fees" className="mb-4 text-h3 font-bold text-ink-900">
              {t('merchant.payments.fees')}
            </h2>
            <dl className="flex flex-col divide-y divide-border-subtle text-body">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 first:pt-0">
                <dt className="flex-1 text-ink-900">{t('merchant.payments.commission')}</dt>
                <dd className="tnum font-semibold text-ink-900" aria-label={t('merchant.payments.commissionSr')}>
                  {formatMoney(summary.data.commissionOre, locale)} · 0 %
                </dd>
                <dd className="flex w-full items-center gap-1.5 text-caption text-success-ink sm:w-auto">
                  <CheckCircle2 aria-hidden className="size-4" />
                  {t('merchant.payments.zeroNote')}
                </dd>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 last:pb-0">
                <dt className="flex-1 text-ink-900">{t('merchant.payments.processing')}</dt>
                <dd className="tnum font-semibold text-ink-900">{formatMoney(0, locale)}</dd>
                <dd className="w-full text-caption text-ink-600 sm:w-auto">{t('merchant.payments.processingNote')}</dd>
              </div>
            </dl>
          </section>
          <p className="text-caption text-ink-600">{t('merchant.payments.refundNote')}</p>
        </>
      )}
    </div>
  );
}

function Statements() {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['merchant', rid, 'statements'],
    queryFn: async () =>
      (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/reports/statements', { params: path(rid) })).data as unknown as StatementList,
  });

  async function pdf(period: string) {
    setBusy(period);
    try {
      await downloadFile(
        '/api/v1/merchant/restaurants/{restaurantId}/reports/statements/{period}.pdf',
        { path: { restaurantId: rid, period }, query: { lang: locale } },
        `opgoerelse-${period}.pdf`,
      );
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error) });
    } finally {
      setBusy(null);
    }
  }

  if (list.isPending) return <Skeleton className="h-64 rounded-lg" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} className={card} />;
  const items = list.data.items;
  return (
    <section className={card} aria-labelledby="statements">
      <h2 id="statements" className="mb-1 text-h3 font-bold text-ink-900">
        {t('merchant.payments.statements')}
      </h2>
      <p className="mb-4 text-body text-ink-600">{t('merchant.payments.statementsNote')}</p>
      {items.length === 0 ? (
        <p className="text-body text-ink-600">{t('merchant.payments.noStatements')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {items.map((s) => (
            <li key={s.period} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <FileText aria-hidden className="size-5 text-ink-600" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink-900 first-letter:uppercase">{monthName(s.period, locale)}</p>
                <p className="tnum text-caption text-ink-600">
                  {s.generated
                    ? t('merchant.payments.statementLine', { count: s.orders ?? 0, net: formatMoney(s.netOre ?? 0, locale) })
                    : t('merchant.payments.notGenerated')}
                </p>
              </div>
              {s.generated ? (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setOpen(s.period)}
                    aria-label={t('merchant.payments.viewFor', { month: monthName(s.period, locale) })}
                  >
                    {t('merchant.payments.view')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === s.period}
                    onClick={() => void pdf(s.period)}
                    aria-label={t('merchant.payments.pdfFor', { month: monthName(s.period, locale) })}
                  >
                    <Download aria-hidden className="size-4" />
                    PDF
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        {open ? <StatementDialog period={open} /> : null}
      </Dialog>
    </section>
  );
}

function StatementDialog({ period }: { period: string }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const statement = useQuery({
    queryKey: ['merchant', rid, 'statement', period],
    queryFn: async () =>
      (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/reports/statements/{period}', { params: { path: { restaurantId: rid, period } } }))
        .data as unknown as Statement,
  });
  const s = statement.data;
  const rows: [string, number, boolean?][] = s
    ? [
        [t('merchant.payments.gross'), s.grossOre],
        [t('merchant.payments.ofWhichDelivery'), s.deliveryFeesOre],
        [t('merchant.payments.discounts'), 0 - s.discountsOre],
        [t('merchant.payments.refunds'), 0 - s.refundsOre],
        [t('merchant.payments.processing'), 0 - s.processingFeesOre],
        [t('merchant.payments.commission'), 0 - s.commissionOre],
        [t('merchant.payments.net'), s.netOre, true],
      ]
    : [];
  return (
    <DialogContent size="lg" title={t('merchant.payments.statementTitle', { month: monthName(period, locale) })}>
      {statement.isPending ? (
        <Skeleton className="h-64 rounded-md" />
      ) : statement.isError ? (
        <ErrorState error={statement.error} onRetry={() => void statement.refetch()} />
      ) : (
        <div className="flex flex-col gap-4 text-body">
          <p className="text-ink-700">
            {s!.merchant.legalName} · CVR {s!.merchant.cvr}
            <br />
            {s!.restaurant.name}, {s!.restaurant.address}
            <br />
            {formatDate(`${s!.from}T12:00:00Z`, locale)} – {formatDate(`${s!.to}T12:00:00Z`, locale)} ·{' '}
            {t('merchant.payments.ordersCount', { count: s!.orders.completed })}
          </p>
          <table className="w-full">
            <caption className="sr-only">{t('merchant.payments.statementTitle', { month: monthName(period, locale) })}</caption>
            <tbody className="divide-y divide-border-subtle">
              {rows.map(([label, ore, strong]) => (
                <tr key={label}>
                  <th scope="row" className={`py-2 pr-4 text-left ${strong ? 'font-bold text-ink-900' : 'font-normal text-ink-700'}`}>
                    {label}
                  </th>
                  <td className={`tnum py-2 text-right ${strong ? 'font-bold text-ink-900' : 'text-ink-900'}`}>{formatMoney(ore, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="w-full">
            <caption className="mb-1 text-left font-semibold text-ink-900">{t('merchant.payments.vat')}</caption>
            <thead className="text-caption text-ink-600">
              <tr>
                <th scope="col" className="py-1 text-left font-semibold">
                  {t('merchant.payments.vatRate')}
                </th>
                <th scope="col" className="py-1 text-right font-semibold">
                  {t('merchant.payments.vatBase')}
                </th>
                <th scope="col" className="py-1 text-right font-semibold">
                  {t('merchant.payments.vatAmount')}
                </th>
              </tr>
            </thead>
            <tbody>
              {s!.vat.map((v) => (
                <tr key={v.rateBp}>
                  <td className="py-1">{formatNumber(v.rateBp / 100, locale)} %</td>
                  <td className="tnum py-1 text-right">{formatMoney(v.grossOre - v.vatOre, locale)}</td>
                  <td className="tnum py-1 text-right">{formatMoney(v.vatOre, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DialogContent>
  );
}
