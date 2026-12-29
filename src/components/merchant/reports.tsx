'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/ui/card';
import { Field, Input, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { formatDate, formatMoney, formatNumber, formatPercent, formatTime } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import {
  PERIODS,
  REPORT_MAX_DAYS,
  downloadFile,
  presetRange,
  previousRange,
  rangeProblem,
  useBranchOverview,
  useReport,
  type CancellationsReport,
  type DriversReport,
  type FulfilmentReport,
  type ItemsReport,
  type PeriodPreset,
  type Range,
  type SummaryReport,
} from '@/lib/merchant/reports';
import { translateDynamic } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { RevenueBars } from './dashboard';

const TABS = ['branches', 'sales', 'items', 'fulfilment', 'cancellations', 'drivers'] as const;
type Tab = (typeof TABS)[number];
const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';

/** Change vs the previous period, as StatCard's delta. */
function delta(now: number, before: number | undefined, locale: 'da' | 'en', goodWhenUp = true) {
  if (before === undefined || before === 0 || now === before) return undefined;
  const change = (now - before) / before;
  return { text: formatPercent(Math.abs(change), locale, 1), direction: change > 0 ? ('up' as const) : ('down' as const), positive: change > 0 === goodWhenUp };
}

/** `/merchant/[rid]/reports` (M16). Period and tab live in the URL. */
export function ReportsPage() {
  const t = useT();
  const locale = useLocale();
  const { rid, can, reportRestaurants } = useMerchant();
  // F41: only for someone with more than one restaurant.
  const tabs = TABS.filter((x) => x !== 'branches' || reportRestaurants > 1);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const preset = (PERIODS as readonly string[]).includes(params.get('period') ?? '') ? (params.get('period') as PeriodPreset) : 'last7';
  const tab = (tabs as readonly string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'sales';
  const range = presetRange(preset, { from: params.get('from') ?? undefined, to: params.get('to') ?? undefined });
  const problem = rangeProblem(range);
  const [exporting, setExporting] = useState(false);

  const setParams = (next: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v === null) sp.delete(k);
      else sp.set(k, v);
    }
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
  };

  async function exportCsv() {
    setExporting(true);
    try {
      await downloadFile(
        '/api/v1/merchant/restaurants/{restaurantId}/reports/orders.csv',
        { path: { restaurantId: rid }, query: { from: range.from, to: range.to, lang: locale } },
        `ordrer-${range.from}-${range.to}.csv`,
      );
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error) });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={t('merchant.reports.title')}
        description={t('merchant.reports.intro')}
        actions={
          can('report.export') ? (
            <Button variant="outline" loading={exporting} disabled={!!problem} onClick={() => void exportCsv()}>
              <Download aria-hidden className="size-4" />
              {t('merchant.reports.exportCsv')}
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('merchant.reports.period')} className="w-52">
          <NativeSelect
            value={preset}
            onChange={(e) => {
              const p = e.target.value as PeriodPreset;
              setParams(p === 'custom' ? { period: p, from: range.from, to: range.to } : { period: p, from: null, to: null });
            }}
          >
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {t(`merchant.reports.periods.${p}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {preset === 'custom' ? (
          <>
            <Field label={t('merchant.reports.from')} className="w-44">
              <Input type="date" value={range.from} onChange={(e) => e.target.value && setParams({ from: e.target.value })} />
            </Field>
            <Field label={t('merchant.reports.to')} className="w-44">
              <Input type="date" value={range.to} onChange={(e) => e.target.value && setParams({ to: e.target.value })} />
            </Field>
          </>
        ) : null}
        <p className="tnum pb-3 text-body text-ink-700">
          {range.from === range.to
            ? formatDate(`${range.from}T12:00:00Z`, locale)
            : `${formatDate(`${range.from}T12:00:00Z`, locale)} – ${formatDate(`${range.to}T12:00:00Z`, locale)}`}
        </p>
      </div>
      {problem ? (
        <p role="alert" className="font-semibold text-danger-ink">
          {problem === 'order' ? t('merchant.reports.errors.order') : t('merchant.reports.errors.tooLong', { max: REPORT_MAX_DAYS })}
        </p>
      ) : (
        <Tabs value={tab} onValueChange={(v) => setParams({ tab: v })} className="flex flex-col gap-6">
          <TabsList aria-label={t('merchant.reports.tabsLabel')}>
            {tabs.map((x) => (
              <TabsTrigger key={x} value={x}>
                {t(`merchant.reports.tabs.${x}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {reportRestaurants > 1 ? (
            <TabsContent value="branches">
              <BranchesTab range={range} />
            </TabsContent>
          ) : null}
          <TabsContent value="sales">
            <SalesTab range={range} />
          </TabsContent>
          <TabsContent value="items">
            <ItemsTab range={range} />
          </TabsContent>
          <TabsContent value="fulfilment">
            <FulfilmentTab range={range} />
          </TabsContent>
          <TabsContent value="cancellations">
            <CancellationsTab range={range} />
          </TabsContent>
          <TabsContent value="drivers">
            <DriversTab range={range} />
          </TabsContent>
        </Tabs>
      )}
      <p className="text-caption text-ink-600">{t('merchant.reports.footnote')}</p>
    </div>
  );
}

/** Loading / error / content for one report. */
function Loaded<T>({ query, children, height = 'h-64' }: { query: ReturnType<typeof useReport<T>>; children: (data: T) => ReactNode; height?: string }) {
  if (query.isPending) return <Skeleton className={`${height} rounded-lg`} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} className={card} />;
  return <>{children(query.data)}</>;
}

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className={card}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3 font-bold text-ink-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SalesTab({ range }: { range: Range }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const now = useReport<SummaryReport>('summary', rid, range);
  const before = useReport<SummaryReport>('summary', rid, previousRange(range));
  const [table, setTable] = useState(false);
  return (
    <Loaded query={now}>
      {(s) => {
        const p = before.data;
        const vat = s.vat.reduce((n, v) => n + v.vatOre, 0);
        return (
          <div className="flex flex-col gap-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
              <StatCard
                label={t('merchant.reports.kpi.revenue')}
                value={formatMoney(s.grossOre, locale)}
                delta={delta(s.grossOre, p?.grossOre, locale)}
                comparison={p ? t('merchant.reports.vsPrevious') : undefined}
              />
              <StatCard
                label={t('merchant.reports.kpi.orders')}
                value={formatNumber(s.orders.completed, locale)}
                delta={delta(s.orders.completed, p?.orders.completed, locale)}
              />
              <StatCard
                label={t('merchant.reports.kpi.average')}
                value={formatMoney(s.averageOrderOre, locale)}
                delta={delta(s.averageOrderOre, p?.averageOrderOre, locale)}
              />
              <StatCard label={t('merchant.reports.kpi.deliveryFees')} value={formatMoney(s.deliveryFeesOre, locale)} />
              <StatCard label={t('merchant.reports.kpi.discounts')} value={formatMoney(s.discountsOre, locale)} />
              <StatCard
                label={t('merchant.reports.kpi.refunds')}
                value={formatMoney(s.refundsOre, locale)}
                delta={delta(s.refundsOre, p?.refundsOre, locale, false)}
              />
            </div>
            <Section
              title={t('merchant.reports.revenueBy', { unit: t(s.groupBy === 'day' ? 'merchant.reports.perDay' : 'merchant.reports.perWeek') })}
              action={
                <Button size="sm" variant="ghost" aria-pressed={table} onClick={() => setTable((v) => !v)}>
                  {t(table ? 'merchant.reports.hideTable' : 'merchant.reports.showTable')}
                </Button>
              }
            >
              {s.orders.completed === 0 ? (
                <p className="text-body text-ink-600">{t('merchant.reports.noOrders')}</p>
              ) : (
                <>
                  <p className="text-body text-ink-700">
                    {t('merchant.reports.salesSentence', { revenue: formatMoney(s.grossOre, locale), count: s.orders.completed })}
                  </p>
                  <RevenueBars series={s.series} showTable={table} />
                </>
              )}
            </Section>
            <div className="grid gap-6 lg:grid-cols-2">
              <Section title={t('merchant.reports.payments')}>
                <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-body">
                  <dt className="text-ink-700">{t('merchant.reports.cash')}</dt>
                  <dd className="tnum text-right text-ink-900">{formatMoney(s.payments.cashOre, locale)}</dd>
                  <dt className="text-ink-700">{t('merchant.reports.terminal')}</dt>
                  <dd className="tnum text-right text-ink-900">{formatMoney(s.payments.terminalOre, locale)}</dd>
                  <dt className="text-ink-700">{t('merchant.reports.tips')}</dt>
                  <dd className="tnum text-right text-ink-900">{formatMoney(s.payments.tipsOre, locale)}</dd>
                  <dt className="text-ink-700">{t('merchant.reports.unpaid')}</dt>
                  <dd className="tnum text-right text-ink-900">{formatMoney(s.payments.unpaidOre, locale)}</dd>
                  <dt className="text-ink-700">{t('merchant.reports.uncollected')}</dt>
                  <dd className="tnum text-right text-ink-900">{formatMoney(s.payments.uncollectedOre, locale)}</dd>
                </dl>
              </Section>
              <Section title={t('merchant.reports.vatAndFees')}>
                <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-body">
                  {s.vat.map((v) => (
                    <FragmentRow
                      key={v.rateBp}
                      label={t('merchant.reports.vatLine', { rate: formatNumber(v.rateBp / 100, locale) })}
                      value={formatMoney(v.vatOre, locale)}
                    />
                  ))}
                  <FragmentRow label={t('merchant.reports.vatTotal')} value={formatMoney(vat, locale)} />
                  <FragmentRow label={t('merchant.reports.commission')} value={formatMoney(s.commissionOre, locale)} />
                  <FragmentRow label={t('merchant.reports.net')} value={formatMoney(s.netOre, locale)} strong />
                </dl>
                <p className="mt-3 text-caption text-ink-600">
                  {t('merchant.reports.lostLine', { count: s.orders.lost, amount: formatMoney(s.orders.lostOre, locale) })}
                </p>
              </Section>
            </div>
          </div>
        );
      }}
    </Loaded>
  );
}

/** F41: every restaurant of the owner (or of a manager of several) next to each other. */
function BranchesTab({ range }: { range: Range }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid } = useMerchant();
  const params = useSearchParams();
  const overview = useBranchOverview(range);
  const [table, setTable] = useState(false);
  const period = new URLSearchParams(params.toString());
  period.set('tab', 'sales');
  return (
    <Loaded query={overview}>
      {(r) => (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={t('merchant.reports.kpi.revenue')}
              value={formatMoney(r.totals.grossOre, locale)}
              delta={delta(r.totals.grossOre, r.totals.previousGrossOre, locale)}
              comparison={t('merchant.reports.vsPrevious')}
            />
            <StatCard label={t('merchant.reports.kpi.orders')} value={formatNumber(r.totals.completed, locale)} />
            <StatCard label={t('merchant.reports.kpi.average')} value={formatMoney(r.totals.averageOrderOre, locale)} />
            <StatCard label={t('merchant.reports.kpi.refunds')} value={formatMoney(r.totals.refundsOre, locale)} />
          </div>
          <Section title={t('merchant.reports.branches.title', { count: r.restaurants.length })}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-left text-body">
                <thead className="text-caption text-ink-600">
                  <tr className="border-b border-border-subtle">
                    <th scope="col" className="py-2 pr-4 font-semibold">
                      {t('merchant.reports.branches.restaurant')}
                    </th>
                    {(
                      [
                        'merchant.reports.kpi.revenue',
                        'merchant.reports.branches.change',
                        'merchant.reports.kpi.orders',
                        'merchant.reports.kpi.average',
                        'merchant.reports.branches.lost',
                        'merchant.reports.kpi.refunds',
                      ] as const
                    ).map((key) => (
                      <th key={key} scope="col" className="py-2 pl-4 text-right font-semibold">
                        {t(key)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {r.restaurants.map((b) => {
                    const d = delta(b.grossOre, b.previousGrossOre, locale);
                    return (
                      <tr key={b.id} className={b.id === rid ? 'bg-brand-50' : undefined}>
                        <th scope="row" className="py-3 pr-4 font-semibold text-ink-900">
                          <Link
                            href={href(`/merchant/${b.id}/reports?${period}`)}
                            className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
                          >
                            {b.name}
                          </Link>
                        </th>
                        <td className="tnum py-3 pl-4 text-right font-semibold text-ink-900">{formatMoney(b.grossOre, locale)}</td>
                        <td className={`tnum py-3 pl-4 text-right ${d ? (d.positive ? 'text-success-ink' : 'text-danger-ink') : 'text-ink-600'}`}>
                          {d ? `${d.direction === 'up' ? '+' : '−'}${d.text}` : '—'}
                        </td>
                        <td className="tnum py-3 pl-4 text-right text-ink-800">{formatNumber(b.completed, locale)}</td>
                        <td className="tnum py-3 pl-4 text-right text-ink-800">{formatMoney(b.averageOrderOre, locale)}</td>
                        <td className="tnum py-3 pl-4 text-right text-ink-800">{formatNumber(b.lost, locale)}</td>
                        <td className="tnum py-3 pl-4 text-right text-ink-800">{formatMoney(b.refundsOre, locale)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>
          <Section
            title={t('merchant.reports.revenueBy', { unit: t('merchant.reports.perDay') })}
            action={
              <Button size="sm" variant="ghost" aria-pressed={table} onClick={() => setTable((v) => !v)}>
                {t(table ? 'merchant.reports.hideTable' : 'merchant.reports.showTable')}
              </Button>
            }
          >
            {r.totals.completed === 0 ? (
              <p className="text-body text-ink-600">{t('merchant.reports.noOrders')}</p>
            ) : (
              <RevenueBars series={r.series.map((s) => ({ bucket: s.day, completed: s.completed, grossOre: s.grossOre }))} showTable={table} />
            )}
          </Section>
        </div>
      )}
    </Loaded>
  );
}

function FragmentRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <>
      <dt className={strong ? 'font-semibold text-ink-900' : 'text-ink-700'}>{label}</dt>
      <dd className={`tnum text-right ${strong ? 'font-bold text-ink-900' : 'text-ink-900'}`}>{value}</dd>
    </>
  );
}

function ItemsTab({ range }: { range: Range }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const items = useReport<ItemsReport>('items', rid, range);
  return (
    <Loaded query={items}>
      {(r) => (
        <Section title={t('merchant.reports.itemsTitle', { count: r.totalQty })}>
          {r.items.length === 0 ? (
            <p className="text-body text-ink-600">{t('merchant.reports.noOrders')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-body">
                <thead className="text-caption text-ink-600">
                  <tr className="border-b border-border-subtle">
                    <th scope="col" className="py-2 pr-4 font-semibold">
                      {t('merchant.reports.item')}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {t('merchant.reports.sold')}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {t('merchant.reports.kpi.revenue')}
                    </th>
                    <th scope="col" className="w-48 py-2 font-semibold">
                      {t('merchant.reports.share')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {r.items.map((i) => (
                    <tr key={`${i.kind}:${i.itemId}`}>
                      <th scope="row" className="py-2 pr-4 font-medium text-ink-900">
                        {(locale === 'en' && i.nameEn) || i.name}
                        {i.kind === 'combo' ? <span className="ml-2 text-caption text-ink-600">{t('merchant.reports.combo')}</span> : null}
                      </th>
                      <td className="tnum py-2 pr-4 text-right">{formatNumber(i.qty, locale)}</td>
                      <td className="tnum py-2 pr-4 text-right">{formatMoney(i.revenueOre, locale)}</td>
                      <td className="py-2">
                        <span className="flex items-center gap-2">
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
                            <span className="block h-full rounded-full bg-brand-600" style={{ width: `${(i.share ?? 0) * 100}%` }} />
                          </span>
                          <span className="tnum w-12 text-right text-caption text-ink-700">{i.share === null ? '—' : formatPercent(i.share, locale)}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}
    </Loaded>
  );
}

function FulfilmentTab({ range }: { range: Range }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const report = useReport<FulfilmentReport>('fulfilment', rid, range);
  const pct = (v: number | null) => (v === null ? '—' : formatPercent(v, locale));
  const min = (v: number | null) => (v === null ? '—' : t('merchant.reports.minutes', { minutes: Math.round(v) }));
  return (
    <Loaded query={report}>
      {(r) => {
        const total = r.fulfilment.reduce((n, f) => n + f.orders, 0);
        return (
          <div className="grid gap-6 lg:grid-cols-2">
            {r.fulfilment.map((f) => (
              <Section key={f.fulfilment} title={t(`merchant.reports.fulfilmentKind.${f.fulfilment}`)}>
                <p className="mb-3 text-body text-ink-700">
                  {t('merchant.reports.mixShare', { share: formatPercent(total ? f.orders / total : 0, locale), count: f.orders })}
                </p>
                <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-body">
                  <FragmentRow label={t('merchant.reports.completed')} value={formatNumber(f.completed, locale)} />
                  <FragmentRow label={t('merchant.reports.lost')} value={formatNumber(f.lost, locale)} />
                  <FragmentRow label={t('merchant.reports.kpi.revenue')} value={formatMoney(f.grossOre, locale)} />
                  <FragmentRow label={t('merchant.reports.kpi.average')} value={formatMoney(f.averageOrderOre, locale)} />
                  <FragmentRow label={t('merchant.reports.avgPrep')} value={min(f.averagePrepMinutes)} />
                  <FragmentRow label={t('merchant.reports.readyOnTime')} value={pct(f.readyOnTimeRate)} />
                  {f.fulfilment === 'delivery' ? (
                    <>
                      <FragmentRow label={t('merchant.reports.deliveredOnTime')} value={pct(f.deliveredOnTimeRate)} />
                      <FragmentRow label={t('merchant.reports.toDoor')} value={min(f.averageMinutesToDoor)} />
                    </>
                  ) : null}
                </dl>
              </Section>
            ))}
          </div>
        );
      }}
    </Loaded>
  );
}

function CancellationsTab({ range }: { range: Range }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const report = useReport<CancellationsReport>('cancellations', rid, range);
  const reason = (r: string | null) => (r ? translateDynamic(t, `merchant.reports.reasons.${r}`, r) : t('merchant.reports.reasons.none'));
  return (
    <Loaded query={report}>
      {(r) => (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={t('merchant.reports.lostOrders')} value={formatNumber(r.lost, locale)} />
            <StatCard label={t('merchant.reports.lostRate')} value={r.lostRate === null ? '—' : formatPercent(r.lostRate, locale, 1)} />
            <StatCard label={t('merchant.reports.lostValue')} value={formatMoney(r.lostOre, locale)} />
          </div>
          {r.lost === 0 ? (
            <p className={`${card} text-body text-ink-600`}>{t('merchant.reports.noLost')}</p>
          ) : (
            <>
              <Section title={t('merchant.reports.byReason')}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[30rem] text-left text-body">
                    <thead className="text-caption text-ink-600">
                      <tr className="border-b border-border-subtle">
                        <th scope="col" className="py-2 pr-4 font-semibold">
                          {t('merchant.reports.outcome')}
                        </th>
                        <th scope="col" className="py-2 pr-4 font-semibold">
                          {t('merchant.reports.reason')}
                        </th>
                        <th scope="col" className="py-2 pr-4 text-right font-semibold">
                          {t('merchant.reports.count')}
                        </th>
                        <th scope="col" className="py-2 text-right font-semibold">
                          {t('merchant.reports.value')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {r.byReason.map((row) => (
                        <tr key={`${row.status}:${row.reason}`}>
                          <td className="py-2 pr-4">{translateDynamic(t, `status.order.${row.status}`, row.status)}</td>
                          <td className="py-2 pr-4">{reason(row.reason)}</td>
                          <td className="tnum py-2 pr-4 text-right">{row.count}</td>
                          <td className="tnum py-2 text-right">{formatMoney(row.lostOre, locale)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>
              <Section title={t('merchant.reports.recentLost')}>
                <ul className="flex flex-col divide-y divide-border-subtle">
                  {r.recent.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-body">
                      <span className="tnum font-semibold text-ink-900">{o.orderNumber}</span>
                      <span className="text-ink-700">{translateDynamic(t, `status.order.${o.status}`, o.status)}</span>
                      <span className="text-ink-600">{reason(o.reason)}</span>
                      <span className="tnum ml-auto text-ink-800">{formatMoney(o.totalOre, locale)}</span>
                      <span className="tnum text-caption text-ink-600">
                        {formatDate(o.createdAt, locale)} {formatTime(o.createdAt, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            </>
          )}
        </div>
      )}
    </Loaded>
  );
}

function DriversTab({ range }: { range: Range }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const report = useReport<DriversReport>('drivers', rid, range);
  const min = (v: number | null) => (v === null ? '—' : t('merchant.reports.minutes', { minutes: Math.round(v) }));
  return (
    <Loaded query={report}>
      {(r) => (
        <Section title={t('merchant.reports.tabs.drivers')}>
          {r.drivers.length === 0 ? (
            <p className="text-body text-ink-600">{t('merchant.reports.noDrivers')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-body">
                <thead className="text-caption text-ink-600">
                  <tr className="border-b border-border-subtle">
                    <th scope="col" className="py-2 pr-4 font-semibold">
                      {t('merchant.reports.driver')}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {t('merchant.reports.delivered')}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {t('merchant.reports.failed')}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {t('merchant.reports.successRate')}
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-semibold">
                      {t('merchant.reports.avgDrive')}
                    </th>
                    <th scope="col" className="py-2 text-right font-semibold">
                      {t('merchant.reports.assignToDoor')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {r.drivers.map((d) => (
                    <tr key={d.driverUserId}>
                      <th scope="row" className="py-2 pr-4 font-medium text-ink-900">
                        {d.name ?? t('merchant.reports.unknownDriver')}
                      </th>
                      <td className="tnum py-2 pr-4 text-right">{d.delivered}</td>
                      <td className="tnum py-2 pr-4 text-right">{d.failed}</td>
                      <td className="tnum py-2 pr-4 text-right">{d.successRate === null ? '—' : formatPercent(d.successRate, locale)}</td>
                      <td className="tnum py-2 pr-4 text-right">{min(d.averageDriveMinutes)}</td>
                      <td className="tnum py-2 text-right">{min(d.averageAssignToDoorMinutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}
    </Loaded>
  );
}
