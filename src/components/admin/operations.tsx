'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Eye, EyeOff, MessageSquarePlus, Star } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { api } from '@/lib/api/client';
import { endSupportMode, readSupportMode, startSupportMode } from '@/lib/api/support-session';
import { useSession } from '@/lib/auth/session';
import { cn } from '@/lib/cn';
import { nameOf } from '@/lib/customer/localized';
import { formatDate, formatDateTime, formatMoney, formatPhone } from '@/lib/format';
import { FINAL_STATUSES } from '@/lib/merchant/orders';
import {
  adminErrorMessage,
  adminKeys,
  COMPLAINT_CATEGORIES,
  COMPLAINT_SOURCES,
  COMPLAINT_MESSAGE_MAX,
  COMPLAINT_STATUSES,
  COMPLAINT_SUBJECT_MAX,
  shortId,
  useAdmin,
  useAdminReviews,
  useAdminUsers,
  useCheckoutDetail,
  useCheckouts,
  CHECKOUT_STATES,
  type CheckoutFilters,
  useComplaint,
  useComplaints,
  useCustomerDetail,
  useCustomers,
  useSupportSessions,
  type AdminOrder,
  type AdminReview,
  type Complaint,
  type TimelineEvent,
} from '@/lib/admin/admin';
import { useDebounced } from '@/lib/use-debounced';
import { useHref, useLocale, useT } from '@/i18n/client';
import { translateDynamic } from '@/i18n/translate';
import { card, DataTable, Facts, FilterTabs, InputError, ListState, LoadMore, Need, Pager, ReasonDialog, SearchBox, Section, td } from './common';

const link = 'font-semibold text-brand-800 underline-offset-4 hover:underline';
const ONLINE = new Set(['online_card', 'online_mobilepay']);

// ---- AD06 orders & checkouts -----------------------------------------------------------------------

/** `/admin/orders` (AD06): checkouts, newest first; search by order number, phone, e-mail or id. */
export function OrdersPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<CheckoutFilters>({ state: 'all', from: '', to: '' });
  const debounced = useDebounced(q, 300);
  const list = useCheckouts(debounced, page, filters);
  const rows = list.data ?? [];
  const setFilter = (next: Partial<CheckoutFilters>) => (setFilters((f) => ({ ...f, ...next })), setPage(1));
  const dirty = filters.state !== 'all' || !!filters.from || !!filters.to || !!q;

  return (
    <Need perm="admin.order.read">
      <div className="flex flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.orders')} description={t('admin.orders.intro')} />
        <FilterTabs
          value={filters.state}
          options={CHECKOUT_STATES}
          onChange={(state) => setFilter({ state })}
          label={t('admin.orders.stateLabel')}
          render={(v) => t(`admin.orders.state.${v}`)}
        />
        <div className="flex flex-wrap items-end gap-3">
          <SearchBox value={q} onChange={(v) => (setQ(v), setPage(1))} label={t('admin.orders.search')} />
          <Field label={t('admin.orders.from')} className="w-44">
            <Input type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilter({ from: e.target.value })} />
          </Field>
          <Field label={t('admin.orders.to')} className="w-44">
            <Input type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilter({ to: e.target.value })} />
          </Field>
          {dirty ? (
            <Button variant="ghost" onClick={() => (setQ(''), setFilters({ state: 'all', from: '', to: '' }), setPage(1))}>
              {t('admin.orders.clearFilters')}
            </Button>
          ) : null}
        </div>
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.common.noResults')}>
          <DataTable
            caption={t('nav.admin.orders')}
            columns={[t('admin.orders.checkout'), t('admin.col.time'), t('admin.orders.customer'), t('admin.orders.orders'), t('admin.col.amount')]}
            numeric={[4]}
          >
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-surface-sunken">
                <th scope="row" className={`${td} whitespace-nowrap`}>
                  <Link href={href(`/admin/orders/${c.id}`)} className={`${link} tnum`}>
                    {c.orders.map((o) => o.orderNumber).join(', ') || shortId(c.id)}
                  </Link>
                </th>
                <td className={`${td} tnum whitespace-nowrap`}>{formatDateTime(c.createdAt, locale)}</td>
                <td className={td}>
                  <span className="block">{c.contact.name}</span>
                  <span className="tnum text-caption whitespace-nowrap text-ink-600">{formatPhone(c.contact.phone)}</span>
                </td>
                <td className={td}>
                  <ul className="flex flex-col gap-1">
                    {c.orders.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-2">
                        <span className="text-ink-800">{o.restaurant}</span>
                        <StatusChip domain="order" value={o.status} size="sm" />
                      </li>
                    ))}
                  </ul>
                </td>
                <td className={`${td} tnum text-right font-semibold whitespace-nowrap`}>{formatMoney(c.totalOre, locale)}</td>
              </tr>
            ))}
          </DataTable>
          <Pager page={page} count={rows.length} onPage={setPage} />
        </ListState>
      </div>
    </Need>
  );
}

/** `/admin/orders/[id]` (AD06): one checkout — its orders, money, deliveries and the merged timeline. */
export function CheckoutDetailPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { id } = useParams<{ id: string }>();
  const c = useCheckoutDetail(id);
  const back = href('/admin/orders');

  return (
    <Need perm="admin.order.read">
      <div className="flex max-w-5xl flex-col gap-6">
        <PageHeader
          className="mb-0"
          title={c.data ? c.data.orders.map((o) => o.orderNumber).join(' + ') : t('admin.orders.checkout')}
          description={c.data ? formatDateTime(c.data.createdAt, locale) : undefined}
          breadcrumb={[{ label: t('nav.admin.orders'), href: back }, { label: shortId(id) }]}
          backHref={back}
          backLabel={t('nav.admin.orders')}
          actions={
            c.data ? (
              <Button asChild variant="outline">
                <Link href={href(`/admin/complaints?new=1&checkout=${id}${c.data.customer ? `&customer=${c.data.customer.id}` : ''}`)}>
                  <MessageSquarePlus aria-hidden />
                  {t('admin.complaints.new')}
                </Link>
              </Button>
            ) : null
          }
        />
        {c.isPending ? (
          <Skeleton className="h-96 rounded-lg" />
        ) : c.isError ? (
          <ErrorState error={c.error} onRetry={() => void c.refetch()} className={card} />
        ) : (
          <>
            <Section title={t('admin.orders.customer')}>
              <Facts
                items={[
                  [t('admin.col.name'), c.data.contact.name],
                  [t('admin.applications.phone'), formatPhone(c.data.contact.phone)],
                  [
                    t('admin.orders.account'),
                    c.data.customer ? (
                      <Link key="c" href={href(`/admin/customers/${c.data.customer.id}`)} className={link}>
                        {c.data.customer.name ?? c.data.customer.email}
                      </Link>
                    ) : (
                      t('admin.orders.guest')
                    ),
                  ],
                  [t('admin.col.amount'), formatMoney(c.data.totalOre, locale)],
                ]}
              />
            </Section>
            {c.data.orders.map((o) => (
              <OrderCard key={o.id} order={o} checkoutId={id} />
            ))}
            <Section title={t('admin.orders.timeline')}>
              <Timeline events={c.data.timeline} orders={c.data.orders} />
            </Section>
          </>
        )}
      </div>
    </Need>
  );
}

function OrderCard({ order: o, checkoutId }: { order: AdminOrder; checkoutId: string }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { can } = useAdmin();
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [amount, setAmount] = useState('');
  const p = o.payment;
  const refundable = p && ONLINE.has(p.method) ? p.amountPaidOre - p.amountRefundedOre : 0;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: adminKeys.checkout(checkoutId) });

  async function cancel(reason: string) {
    await api.POST('/api/v1/admin/orders/{orderId}/cancel', { params: { path: { orderId: o.id } }, body: { reason } });
    toast.success({ title: t('admin.orders.cancelled', { number: o.orderNumber }) });
    refresh();
  }

  async function refund(reason: string) {
    const ore = Math.round(Number(amount.replace(/\./g, '').replace(',', '.')) * 100);
    if (!Number.isFinite(ore) || ore < 1 || ore > refundable) throw new InputError(t('admin.orders.refundAmountInvalid'));
    await api.POST('/api/v1/admin/orders/{orderId}/refunds', { params: { path: { orderId: o.id } }, body: { amountOre: ore, reason } });
    toast.success({ title: t('admin.orders.refunded') });
    setAmount('');
    refresh();
  }

  return (
    <Section
      title={
        <span className="flex flex-wrap items-center gap-3">
          <span className="tnum">{o.orderNumber}</span>
          <Link href={href(`/admin/restaurants/${o.restaurantId}`)} className="text-body font-semibold text-brand-800 underline-offset-4 hover:underline">
            {o.restaurant?.name ?? t('admin.orders.restaurant')}
          </Link>
          <StatusChip domain="order" value={o.status} size="sm" />
        </span>
      }
      actions={
        <div className="flex flex-wrap gap-2">
          {refundable > 0 && can('admin.payment.refund') ? (
            <Button variant="outline" size="sm" onClick={() => setRefunding(true)}>
              {t('admin.orders.refund')}
            </Button>
          ) : null}
          {!FINAL_STATUSES.has(o.status) && can('admin.order.cancel') ? (
            <Button variant="danger" size="sm" onClick={() => setCancelling(true)}>
              {t('admin.orders.cancel')}
            </Button>
          ) : null}
        </div>
      }
    >
      <ul className="flex flex-col divide-y divide-border-subtle">
        {o.items.map((item) => (
          <li key={item.id} className="tnum flex justify-between gap-3 py-2 text-body">
            <span>
              {item.qty} × {nameOf(locale, item)}
              {item.variant ? ` (${nameOf(locale, item.variant)})` : ''}
            </span>
            <span>{formatMoney(item.lineTotalOre, locale)}</span>
          </li>
        ))}
      </ul>
      <Facts
        items={[
          [t('admin.orders.fulfilment'), t(`admin.orders.${o.fulfilment}`)],
          [t('admin.col.amount'), formatMoney(o.totalOre, locale)],
          [
            t('admin.orders.payment'),
            p ? (
              <span key="p" className="flex flex-wrap items-center gap-2">
                {translateDynamic(t, `admin.orders.method.${p.method}`, p.method)}
                <StatusChip domain="payment" value={p.status} size="sm" />
              </span>
            ) : (
              '—'
            ),
          ],
          [t('admin.orders.paidRefunded'), p ? `${formatMoney(p.amountPaidOre, locale)} / ${formatMoney(p.amountRefundedOre, locale)}` : '—'],
          [t('admin.orders.cancelReason'), o.cancelReason ? `${o.cancelReason}${o.cancelNote ? ` · ${o.cancelNote}` : ''}` : null],
          [
            t('admin.orders.delivery'),
            o.assignments.length
              ? o.assignments
                  .map((a) => `${translateDynamic(t, `status.assignment.${a.status}`, a.status)}${a.failReason ? ` (${a.failReason})` : ''}`)
                  .join(' → ')
              : null,
          ],
        ]}
      />
      {o.refunds.length ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-caption font-semibold text-ink-700">{t('admin.orders.refunds')}</h3>
          {o.refunds.map((r) => (
            <p key={r.id} className="tnum text-body text-ink-800">
              {formatDateTime(r.createdAt, locale)} · {formatMoney(r.amountOre, locale)} · {r.reason}
            </p>
          ))}
        </div>
      ) : null}
      <ReasonDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={t('admin.orders.cancelTitle', { number: o.orderNumber })}
        body={t('admin.orders.cancelBody')}
        confirmLabel={t('admin.orders.cancel')}
        danger
        min={3}
        max={200}
        onConfirm={cancel}
      />
      <ReasonDialog
        open={refunding}
        onOpenChange={setRefunding}
        title={t('admin.orders.refundTitle', { number: o.orderNumber })}
        body={t('admin.orders.refundBody', { max: formatMoney(refundable, locale) })}
        confirmLabel={t('admin.orders.refund')}
        onConfirm={refund}
      >
        <Field label={t('admin.orders.refundAmount')} hint={t('admin.orders.refundMax', { max: formatMoney(refundable, locale) })} required>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" />
        </Field>
      </ReasonDialog>
    </Section>
  );
}

function Timeline({ events, orders }: { events: TimelineEvent[]; orders: AdminOrder[] }) {
  const t = useT();
  const locale = useLocale();
  const number = (id: string | null) => (id ? (orders.find((o) => o.id === id)?.orderNumber ?? '') : '');
  if (events.length === 0) return <p className="text-body text-ink-700">{t('admin.orders.noEvents')}</p>;
  return (
    <ol className="flex flex-col gap-0 border-l-2 border-border-subtle pl-4">
      {events.map((e, i) => (
        <li key={i} className="relative py-2">
          <span aria-hidden className="absolute top-3.5 -left-[1.3rem] size-2.5 rounded-full bg-ink-500" />
          <p className="tnum text-caption text-ink-600">
            {formatDateTime(e.at, locale)}
            {number(e.orderId) ? ` · ${number(e.orderId)}` : ''}
            {e.actorRole ? ` · ${translateDynamic(t, `role.${e.actorRole}`, e.actorRole)}` : ''}
          </p>
          <p className="text-body text-ink-900">{describe(t, locale, e)}</p>
          {e.reason ? <p className="text-caption text-ink-700">“{e.reason}”</p> : null}
          {e.error ? <p className="text-caption text-danger-ink">{e.error}</p> : null}
        </li>
      ))}
    </ol>
  );
}

function describe(t: ReturnType<typeof useT>, locale: ReturnType<typeof useLocale>, e: TimelineEvent): string {
  switch (e.kind) {
    case 'order_status':
      return t('admin.timeline.order', { to: translateDynamic(t, `status.order.${e.to}`, e.to ?? '') });
    case 'delivery_status':
      return t('admin.timeline.delivery', { to: translateDynamic(t, `status.assignment.${e.to}`, e.to ?? '') });
    case 'payment':
      return t('admin.timeline.payment', {
        type: translateDynamic(t, `admin.timeline.tx.${e.type}`, e.type ?? ''),
        amount: formatMoney(e.amountOre ?? 0, locale),
      });
    case 'notification':
      return t('admin.timeline.notification', { template: e.template ?? '', channel: e.channel ?? '', status: e.status ?? '' });
    case 'audit':
      return t('admin.timeline.audit', { action: e.action ?? '' });
    case 'complaint':
      return t('admin.timeline.complaint', { subject: e.subject ?? '' });
  }
}

// ---- AD07 customers ----------------------------------------------------------------------------------

/** `/admin/customers` (AD07). */
export function CustomersPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(q, 300);
  const list = useCustomers(debounced, page);
  const rows = list.data ?? [];

  return (
    <Need perm="admin.customer.read">
      <div className="flex flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.customers')} />
        <SearchBox value={q} onChange={(v) => (setQ(v), setPage(1))} label={t('admin.customers.search')} />
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.common.noResults')}>
          <DataTable
            caption={t('nav.admin.customers')}
            columns={[
              t('admin.col.name'),
              t('admin.applications.email'),
              t('admin.applications.phone'),
              t('admin.orders.orders'),
              t('admin.col.created'),
              t('admin.col.status'),
            ]}
            numeric={[3]}
          >
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-surface-sunken">
                <th scope="row" className={td}>
                  <Link href={href(`/admin/customers/${c.id}`)} className={link}>
                    {c.name ?? '—'}
                  </Link>
                </th>
                <td className={td}>{c.email ?? '—'}</td>
                <td className={`${td} tnum`}>{c.phone ? formatPhone(c.phone) : '—'}</td>
                <td className={`${td} tnum text-right`}>{c.orders}</td>
                <td className={`${td} tnum`}>{formatDate(c.createdAt, locale)}</td>
                <td className={td}>
                  <StatusChip domain="account" value={c.status} size="sm" />
                </td>
              </tr>
            ))}
          </DataTable>
          <Pager page={page} count={rows.length} onPage={setPage} />
        </ListState>
      </div>
    </Need>
  );
}

/** `/admin/customers/[id]` (AD07): profile, order counts, recent checkouts, complaints; block or unblock. */
export function CustomerDetailPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { id } = useParams<{ id: string }>();
  const { can } = useAdmin();
  const queryClient = useQueryClient();
  const c = useCustomerDetail(id);
  const [action, setAction] = useState<'block' | 'unblock' | null>(null);
  const [blockPhone, setBlockPhone] = useState(false);
  const back = href('/admin/customers');

  async function run(reason: string) {
    const { data } =
      action === 'block'
        ? await api.POST('/api/v1/admin/customers/{id}/block', { params: { path: { id } }, body: { reason, blockPhone } })
        : await api.POST('/api/v1/admin/customers/{id}/unblock', { params: { path: { id } }, body: { reason } });
    queryClient.setQueryData(adminKeys.customer(id), data);
    void queryClient.invalidateQueries({ queryKey: adminKeys.customers });
    toast.success({ title: t(action === 'block' ? 'admin.customers.blocked' : 'admin.customers.unblocked') });
    setBlockPhone(false);
  }

  return (
    <Need perm="admin.customer.read">
      <div className="flex max-w-5xl flex-col gap-6">
        <PageHeader
          className="mb-0"
          title={c.data?.name ?? c.data?.email ?? t('nav.admin.customers')}
          breadcrumb={[{ label: t('nav.admin.customers'), href: back }, { label: c.data?.name ?? '…' }]}
          backHref={back}
          backLabel={t('nav.admin.customers')}
          actions={
            c.data && can('admin.customer.block') ? (
              c.data.status === 'active' ? (
                <Button variant="danger" onClick={() => setAction('block')}>
                  <Ban aria-hidden />
                  {t('admin.customers.block')}
                </Button>
              ) : c.data.status === 'blocked' ? (
                <Button onClick={() => setAction('unblock')}>{t('admin.customers.unblock')}</Button>
              ) : null
            ) : null
          }
        />
        {c.isPending ? (
          <Skeleton className="h-96 rounded-lg" />
        ) : c.isError ? (
          <ErrorState error={c.error} onRetry={() => void c.refetch()} className={card} />
        ) : (
          <>
            <Section title={t('admin.customers.profile')} actions={<StatusChip domain="account" value={c.data.status} />}>
              {c.data.phoneBlocked ? <Alert tone="danger">{t('admin.customers.phoneBlocked')}</Alert> : null}
              <Facts
                items={[
                  [
                    t('admin.applications.email'),
                    c.data.email ? `${c.data.email}${c.data.emailVerified ? ' ✓' : ` (${t('admin.customers.unverified')})`}` : '—',
                  ],
                  [
                    t('admin.applications.phone'),
                    c.data.phone ? `${formatPhone(c.data.phone)}${c.data.phoneVerified ? ' ✓' : ` (${t('admin.customers.unverified')})`}` : '—',
                  ],
                  [t('common.language'), c.data.locale === 'en' ? t('common.english') : t('common.danish')],
                  [t('admin.col.created'), formatDate(c.data.createdAt, locale)],
                  [t('admin.customers.lastLogin'), c.data.lastLoginAt ? formatDateTime(c.data.lastLoginAt, locale) : '—'],
                ]}
              />
            </Section>
            <Section title={t('admin.orders.orders')}>
              <Facts
                className="sm:grid-cols-4"
                items={[
                  [t('admin.customers.total'), c.data.orders.total],
                  [t('admin.customers.completed'), c.data.orders.completed],
                  [t('admin.customers.lost'), c.data.orders.lost],
                  [t('admin.customers.spent'), formatMoney(c.data.orders.spentOre, locale)],
                ]}
              />
              {c.data.recentCheckouts.length ? (
                <ul className="divide-y divide-border-subtle">
                  {c.data.recentCheckouts.map((co) => (
                    <li key={co.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <Link href={href(`/admin/orders/${co.id}`)} className={`${link} tnum`}>
                        {co.orders.map((o) => o.orderNumber).join(', ')}
                      </Link>
                      <span className="text-caption text-ink-600">{co.orders.map((o) => o.restaurant).join(', ')}</span>
                      <span className="tnum text-body">
                        {formatDate(co.createdAt, locale)} · {formatMoney(co.totalOre, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>
            <Section
              title={t('nav.admin.complaints')}
              actions={
                <Button asChild variant="outline" size="sm">
                  <Link href={href(`/admin/complaints?new=1&customer=${id}`)}>{t('admin.complaints.new')}</Link>
                </Button>
              }
            >
              {c.data.complaints.length === 0 ? (
                <p className="text-body text-ink-700">{t('admin.customers.noComplaints')}</p>
              ) : (
                <ul className="divide-y divide-border-subtle">
                  {c.data.complaints.map((x) => (
                    <li key={x.id} className="flex items-center justify-between gap-3 py-3">
                      <Link href={href(`/admin/complaints/${x.id}`)} className={link}>
                        {x.subject}
                      </Link>
                      <StatusChip domain="complaint" value={x.status} size="sm" />
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <ReasonDialog
              open={action !== null}
              onOpenChange={(o) => !o && setAction(null)}
              title={t(action === 'unblock' ? 'admin.customers.unblockTitle' : 'admin.customers.blockTitle')}
              body={t(action === 'unblock' ? 'admin.customers.unblockBody' : 'admin.customers.blockBody')}
              confirmLabel={t(action === 'unblock' ? 'admin.customers.unblock' : 'admin.customers.block')}
              danger={action === 'block'}
              onConfirm={run}
            >
              {action === 'block' && c.data.phone ? (
                <Checkbox
                  label={t('admin.customers.blockPhone', { phone: formatPhone(c.data.phone) })}
                  checked={blockPhone}
                  onCheckedChange={(v) => setBlockPhone(v === true)}
                />
              ) : null}
            </ReasonDialog>
          </>
        )}
      </div>
    </Need>
  );
}

// ---- AD08 complaints -------------------------------------------------------------------------------

const COMPLAINT_TABS = ['open', 'in_progress', 'resolved', ''] as const;

/** `/admin/complaints` (AD08): support cases; `?new=1&checkout=&customer=` opens the form prefilled. */
export function ComplaintsPage({ prefill }: { prefill: { open: boolean; checkoutId?: string; customerUserId?: string; restaurantOrderId?: string } }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [status, setStatus] = useState<(typeof COMPLAINT_TABS)[number]>('open');
  const [mine, setMine] = useState(false);
  const [source, setSource] = useState<'' | (typeof COMPLAINT_SOURCES)[number]>('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(prefill.open);
  const list = useComplaints({ status, mine, page, source });
  const rows = list.data ?? [];

  return (
    <Need perm="admin.complaint.manage">
      <div className="flex flex-col gap-6">
        <PageHeader
          className="mb-0"
          title={t('nav.admin.complaints')}
          actions={<Button onClick={() => setCreating(true)}>{t('admin.complaints.new')}</Button>}
        />
        <FilterTabs
          value={status}
          options={COMPLAINT_TABS}
          onChange={(v) => (setStatus(v), setPage(1))}
          label={t('admin.common.status')}
          render={(s) => (s ? t(`status.complaint.${s}`) : t('admin.common.all'))}
        />
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t('admin.complaints.source')} className="w-56">
            <NativeSelect value={source} onChange={(e) => (setSource(e.target.value as typeof source), setPage(1))}>
              <option value="">{t('admin.common.all')}</option>
              {COMPLAINT_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {t(`admin.complaints.sources.${s}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Switch label={t('admin.complaints.mine')} checked={mine} onCheckedChange={(v) => (setMine(v), setPage(1))} />
        </div>
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.complaints.empty')}>
          <DataTable
            caption={t('nav.admin.complaints')}
            columns={[
              t('admin.complaints.subject'),
              t('admin.complaints.category'),
              t('admin.col.created'),
              t('admin.complaints.assigned'),
              t('admin.col.status'),
            ]}
          >
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-surface-sunken">
                <th scope="row" className={td}>
                  <Link href={href(`/admin/complaints/${c.id}`)} className={link}>
                    {c.subject}
                  </Link>
                  {c.source === 'customer' ? (
                    <Badge tone="transit" className="ml-2">
                      {t('admin.complaints.sources.customer')}
                    </Badge>
                  ) : null}
                </th>
                <td className={td}>{t(`admin.complaints.categories.${c.category}`)}</td>
                <td className={`${td} tnum whitespace-nowrap`}>{formatDateTime(c.createdAt, locale)}</td>
                <td className={td}>{c.assignedTo ? <AdminName id={c.assignedTo} /> : '—'}</td>
                <td className={td}>
                  <StatusChip domain="complaint" value={c.status} size="sm" />
                </td>
              </tr>
            ))}
          </DataTable>
          <Pager page={page} count={rows.length} onPage={setPage} />
        </ListState>
        <NewComplaint open={creating} onOpenChange={setCreating} prefill={prefill} />
      </div>
    </Need>
  );
}

/** Admin names come from the admin-users list (super only); others see "an admin" / "you". */
function AdminName({ id }: { id: string }) {
  const t = useT();
  const { userId, isSuper } = useAdmin();
  const users = useAdminUsers();
  if (id === userId) return <>{t('admin.complaints.you')}</>;
  if (!isSuper) return <>{t('admin.complaints.otherAdmin')}</>;
  const u = users.data?.find((x) => x.userId === id);
  return <>{u?.name ?? u?.email ?? shortId(id)}</>;
}

function NewComplaint({
  open,
  onOpenChange,
  prefill,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  prefill: { checkoutId?: string; customerUserId?: string; restaurantOrderId?: string };
}) {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const { userId } = useAdmin();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<(typeof COMPLAINT_CATEGORIES)[number]>('missing_item');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [assignMe, setAssignMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (subject.trim().length < 3) return setError(t('admin.complaints.subjectShort'));
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.POST('/api/v1/admin/complaints', {
        body: {
          category,
          subject: subject.trim(),
          message: message.trim() || undefined,
          checkoutId: prefill.checkoutId,
          customerUserId: prefill.customerUserId,
          restaurantOrderId: prefill.restaurantOrderId,
          assignedTo: assignMe ? userId : undefined,
        },
      });
      void queryClient.invalidateQueries({ queryKey: adminKeys.complaints });
      toast.success({ title: t('admin.complaints.created') });
      onOpenChange(false);
      router.push(href(`/admin/complaints/${(data as Complaint).id}`));
    } catch (e) {
      setError(adminErrorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('admin.complaints.new')}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button loading={busy} onClick={() => void create()}>
              {t('admin.complaints.create')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {prefill.checkoutId || prefill.customerUserId ? (
            <p className="text-caption text-ink-700">
              {[
                prefill.checkoutId && t('admin.complaints.linkedCheckout', { id: shortId(prefill.checkoutId) }),
                prefill.customerUserId && t('admin.complaints.linkedCustomer'),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          ) : null}
          <Field label={t('admin.complaints.category')} required>
            <NativeSelect value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              {COMPLAINT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`admin.complaints.categories.${c}`)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={t('admin.complaints.subject')} required>
            <Input value={subject} maxLength={COMPLAINT_SUBJECT_MAX} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label={t('admin.complaints.customerSaid')} optionalText={t('common.optional')}>
            <Textarea rows={4} maxLength={COMPLAINT_MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          <Checkbox label={t('admin.complaints.assignMe')} checked={assignMe} onCheckedChange={(v) => setAssignMe(v === true)} />
          <FormError message={error} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** `/admin/complaints/[id]` (AD08): notes, status, assignment and resolution. */
export function ComplaintDetailPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { id } = useParams<{ id: string }>();
  const { userId } = useAdmin();
  const queryClient = useQueryClient();
  const c = useComplaint(id);
  const [kind, setKind] = useState<'support' | 'customer'>('support');
  const [text, setText] = useState('');
  const [resolution, setResolution] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const back = href('/admin/complaints');

  const store = (data: unknown) => {
    queryClient.setQueryData(adminKeys.complaint(id), data);
    void queryClient.invalidateQueries({ queryKey: adminKeys.complaints });
  };

  async function patch(body: { status?: (typeof COMPLAINT_STATUSES)[number]; assignedTo?: string | null; resolution?: string }, what: string) {
    if (!c.data) return;
    setBusy(what);
    setError(null);
    try {
      const { data } = await api.PATCH('/api/v1/admin/complaints/{id}', { params: { path: { id } }, body: { version: c.data.version, ...body } });
      store(data);
      toast.success({ title: t('admin.complaints.saved') });
      if (body.resolution) setResolution('');
    } catch (e) {
      setError(adminErrorMessage(t, e));
      void c.refetch();
    } finally {
      setBusy(null);
    }
  }

  async function addNote() {
    if (!text.trim()) return;
    setBusy('note');
    setError(null);
    try {
      const { data } = await api.POST('/api/v1/admin/complaints/{id}/messages', { params: { path: { id } }, body: { kind, text: text.trim() } });
      store(data);
      setText('');
    } catch (e) {
      setError(adminErrorMessage(t, e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Need perm="admin.complaint.manage">
      <div className="flex max-w-4xl flex-col gap-6">
        <PageHeader
          className="mb-0"
          title={c.data?.subject ?? t('nav.admin.complaints')}
          breadcrumb={[{ label: t('nav.admin.complaints'), href: back }, { label: c.data?.subject ?? '…' }]}
          backHref={back}
          backLabel={t('nav.admin.complaints')}
        />
        {c.isPending ? (
          <Skeleton className="h-96 rounded-lg" />
        ) : c.isError ? (
          <ErrorState error={c.error} onRetry={() => void c.refetch()} className={card} />
        ) : (
          <>
            <Section
              title={t('admin.complaints.case')}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip domain="complaint" value={c.data.status} />
                  {c.data.status === 'open' ? (
                    <Button size="sm" variant="outline" loading={busy === 'progress'} onClick={() => void patch({ status: 'in_progress' }, 'progress')}>
                      {t('admin.complaints.startWork')}
                    </Button>
                  ) : null}
                  {c.data.assignedTo !== userId && c.data.status !== 'resolved' ? (
                    <Button size="sm" variant="outline" loading={busy === 'assign'} onClick={() => void patch({ assignedTo: userId }, 'assign')}>
                      {t('admin.complaints.takeIt')}
                    </Button>
                  ) : null}
                </div>
              }
            >
              <Facts
                items={[
                  [t('admin.complaints.category'), t(`admin.complaints.categories.${c.data.category}`)],
                  [t('admin.col.created'), formatDateTime(c.data.createdAt, locale)],
                  [t('admin.complaints.assigned'), c.data.assignedTo ? <AdminName key="a" id={c.data.assignedTo} /> : '—'],
                  [
                    t('admin.complaints.linked'),
                    <span key="l" className="flex flex-wrap gap-3">
                      {c.data.checkoutId ? (
                        <Link href={href(`/admin/orders/${c.data.checkoutId}`)} className={link}>
                          {t('admin.orders.checkout')}
                        </Link>
                      ) : null}
                      {c.data.customerUserId ? (
                        <Link href={href(`/admin/customers/${c.data.customerUserId}`)} className={link}>
                          {t('admin.orders.customer')}
                        </Link>
                      ) : null}
                      {c.data.restaurantId ? (
                        <Link href={href(`/admin/restaurants/${c.data.restaurantId}`)} className={link}>
                          {t('admin.orders.restaurant')}
                        </Link>
                      ) : null}
                      {!c.data.checkoutId && !c.data.customerUserId && !c.data.restaurantId ? '—' : null}
                    </span>,
                  ],
                ]}
              />
              {c.data.resolution ? (
                <Alert tone="success" title={t('admin.complaints.resolution')}>
                  {c.data.resolution}
                </Alert>
              ) : null}
            </Section>

            {c.data.photos.length ? <ComplaintPhotos complaintId={id} photos={c.data.photos} /> : null}

            <Section title={t('admin.complaints.notes')}>
              {c.data.messages.length === 0 ? (
                <p className="text-body text-ink-700">{t('admin.complaints.noNotes')}</p>
              ) : (
                <ol className="flex flex-col gap-3">
                  {c.data.messages.map((m, i) => (
                    <li key={i} className={cn('rounded-md p-3', m.kind === 'customer' ? 'bg-brand-50' : 'bg-surface-sunken')}>
                      <p className="text-caption text-ink-600">
                        {t(`admin.complaints.kind.${m.kind}`)} · {formatDateTime(m.at, locale)}
                      </p>
                      <p className="text-body whitespace-pre-wrap text-ink-900">{m.text}</p>
                    </li>
                  ))}
                </ol>
              )}
              <div className="flex flex-col gap-3 border-t border-border-subtle pt-4">
                <Field label={t('admin.complaints.addNote')}>
                  <Textarea rows={3} maxLength={COMPLAINT_MESSAGE_MAX} value={text} onChange={(e) => setText(e.target.value)} />
                </Field>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-body text-ink-800">
                    {t('admin.complaints.noteKind')}
                    <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                      <option value="support">{t('admin.complaints.kind.support')}</option>
                      <option value="customer">{t('admin.complaints.kind.customer')}</option>
                    </NativeSelect>
                  </label>
                  <Button variant="outline" disabled={!text.trim()} loading={busy === 'note'} onClick={() => void addNote()}>
                    {t('admin.complaints.saveNote')}
                  </Button>
                </div>
              </div>
            </Section>

            {c.data.status !== 'resolved' ? (
              <Section title={t('admin.complaints.resolve')}>
                <Field label={t('admin.complaints.resolution')} hint={t('admin.complaints.resolutionHint')}>
                  <Textarea rows={3} maxLength={COMPLAINT_MESSAGE_MAX} value={resolution} onChange={(e) => setResolution(e.target.value)} />
                </Field>
                <Button
                  className="self-start"
                  disabled={resolution.trim().length < 3}
                  loading={busy === 'resolve'}
                  onClick={() => void patch({ status: 'resolved', resolution: resolution.trim() }, 'resolve')}
                >
                  {t('admin.complaints.markResolved')}
                </Button>
              </Section>
            ) : (
              <Button variant="outline" className="self-start" loading={busy === 'reopen'} onClick={() => void patch({ status: 'open' }, 'reopen')}>
                {t('admin.complaints.reopen')}
              </Button>
            )}
            <FormError message={error} />
          </>
        )}
      </div>
    </Need>
  );
}

// ---- AD09 review moderation ------------------------------------------------------------------------

const REVIEW_TABS = ['reported', 'pending', 'hidden', 'published'] as const;

/** `/admin/reviews` (AD09): reported and flagged reviews first; publish or hide with a reason. */
export function ReviewModerationPage() {
  const t = useT();
  const [status, setStatus] = useState<(typeof REVIEW_TABS)[number]>('reported');
  const list = useAdminReviews(status);
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const [action, setAction] = useState<{ review: AdminReview; to: 'publish' | 'hide' } | null>(null);
  const queryClient = useQueryClient();

  async function run(reason: string) {
    if (!action) return;
    const params = { path: { id: action.review.id } };
    if (action.to === 'publish') await api.POST('/api/v1/admin/reviews/{id}/publish', { params, body: { reason } });
    else await api.POST('/api/v1/admin/reviews/{id}/hide', { params, body: { reason } });
    toast.success({ title: t(action.to === 'publish' ? 'admin.reviews.published' : 'admin.reviews.hidden') });
    void queryClient.invalidateQueries({ queryKey: adminKeys.reviews });
  }

  return (
    <Need perm="admin.review.moderate">
      <div className="flex flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.reviews')} description={t('admin.reviews.intro')} />
        <FilterTabs value={status} options={REVIEW_TABS} onChange={setStatus} label={t('admin.common.status')} render={(s) => t(`status.review.${s}`)} />
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.reviews.empty')}>
          <ul className="flex flex-col gap-4">
            {rows.map((r) => (
              <ReviewCard key={r.id} review={r} onAction={(to) => setAction({ review: r, to })} />
            ))}
          </ul>
          <LoadMore hasNext={!!list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
        </ListState>
        <ReasonDialog
          open={action !== null}
          onOpenChange={(o) => !o && setAction(null)}
          title={t(action?.to === 'publish' ? 'admin.reviews.publishTitle' : 'admin.reviews.hideTitle')}
          body={action?.to === 'hide' ? t('admin.reviews.hideBody') : undefined}
          confirmLabel={t(action?.to === 'publish' ? 'admin.reviews.publish' : 'admin.reviews.hide')}
          danger={action?.to === 'hide'}
          onConfirm={run}
        />
      </div>
    </Need>
  );
}

function ReviewCard({ review: r, onAction }: { review: AdminReview; onAction: (to: 'publish' | 'hide') => void }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  return (
    <li className={cn(card, 'flex flex-col gap-3')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-3">
          <span role="img" aria-label={t('merchant.reviews.stars', { rating: r.rating })} className="inline-flex gap-0.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} aria-hidden className={cn('size-4', n <= r.rating ? 'fill-rating text-rating' : 'fill-transparent text-border-strong')} />
            ))}
          </span>
          <span className="font-semibold text-ink-900">{r.author}</span>
          <span className="text-caption text-ink-600">{formatDate(r.createdAt, locale)}</span>
        </span>
        <StatusChip domain="review" value={r.status} size="sm" />
      </div>
      {r.comment ? (
        <p className="text-body whitespace-pre-wrap text-ink-900">{r.comment}</p>
      ) : (
        <p className="text-body text-ink-600 italic">{t('admin.reviews.noComment')}</p>
      )}
      {r.flags.length ? (
        <div className="flex flex-wrap gap-2">
          {r.flags.map((f) => (
            <Badge key={f} tone="warning">
              {t(`admin.reviews.flags.${f}`)}
            </Badge>
          ))}
        </div>
      ) : null}
      {r.reports?.length ? (
        <div className="flex flex-col gap-1 rounded-md bg-warning-tint p-3">
          <p className="text-caption font-semibold text-warning-ink">{t('admin.reviews.reports', { n: r.reports.length })}</p>
          {r.reports.map((rep) => (
            <p key={rep.id} className="text-caption text-ink-800">
              {t(`admin.reviews.reportReasons.${rep.reason}`)} ·{' '}
              {translateDynamic(t, `role.${rep.reporterType === 'staff' ? 'owner' : rep.reporterType}`, rep.reporterType)}
              {rep.note ? ` · “${rep.note}”` : ''}
            </p>
          ))}
        </div>
      ) : null}
      {r.moderation ? (
        <p className="text-caption text-ink-600">
          {t('admin.reviews.moderated', { date: formatDateTime(r.moderation.at, locale) })}
          {r.moderation.reason ? ` · ${r.moderation.reason}` : ''}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={href(`/admin/restaurants/${r.restaurantId}`)} className="text-caption font-semibold text-brand-800 underline-offset-4 hover:underline">
          {t('admin.orders.restaurant')}
        </Link>
        <div className="flex gap-2">
          {r.status !== 'published' ? (
            <Button size="sm" variant="outline" onClick={() => onAction('publish')}>
              <Eye aria-hidden />
              {t('admin.reviews.publish')}
            </Button>
          ) : null}
          {r.status !== 'hidden' ? (
            <Button size="sm" variant="outline" onClick={() => onAction('hide')}>
              <EyeOff aria-hidden />
              {t('admin.reviews.hide')}
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

// ---- AD14 support sessions ---------------------------------------------------------------------------

/** `/admin/support-sessions` (AD14): your running sessions (super: everyone's); open your own, end one. */
export function SupportSessionsPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const me = useSession().data?.user.id;
  const { isSuper } = useAdmin();
  const queryClient = useQueryClient();
  const [all, setAll] = useState(false);
  const [active, setActive] = useState(true);
  const list = useSupportSessions({ all: isSuper && all, active });
  const rows = list.data ?? [];
  const [ending, setEnding] = useState<string | null>(null);

  async function end(id: string) {
    setEnding(id);
    try {
      await api.DELETE('/api/v1/admin/support-sessions/{id}', { params: { path: { id } } });
      if (readSupportMode()?.id === id) endSupportMode();
      toast.success({ title: t('admin.support.ended') });
      void queryClient.invalidateQueries({ queryKey: adminKeys.supportSessions });
    } catch (e) {
      toast.error({ title: adminErrorMessage(t, e) });
    } finally {
      setEnding(null);
    }
  }

  return (
    <Need perm="admin.support.session">
      <div className="flex flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.supportSessions')} description={t('admin.support.intro')} />
        <div className="flex flex-wrap gap-6">
          <Switch label={t('admin.support.activeOnly')} checked={active} onCheckedChange={setActive} />
          {isSuper ? <Switch label={t('admin.support.everyone')} checked={all} onCheckedChange={setAll} /> : null}
        </div>
        <Alert tone="info">{t('admin.support.howTo')}</Alert>
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.support.empty')} emptyBody={t('admin.support.emptyBody')}>
          <DataTable
            caption={t('nav.admin.supportSessions')}
            columns={[
              t('admin.col.restaurant'),
              t('admin.support.admin'),
              t('admin.common.reason'),
              t('admin.support.started'),
              t('admin.support.expires'),
              '',
            ]}
          >
            {rows.map((s) => (
              <tr key={s.id}>
                <th scope="row" className={td}>
                  <Link href={href(`/admin/restaurants/${s.restaurantId}`)} className={link}>
                    {s.restaurantName ?? shortId(s.restaurantId)}
                  </Link>
                </th>
                <td className={td}>{s.adminEmail ?? '—'}</td>
                <td className={td}>{s.reason}</td>
                <td className={`${td} tnum whitespace-nowrap`}>{formatDateTime(s.startedAt, locale)}</td>
                <td className={`${td} tnum whitespace-nowrap`}>
                  {s.endedAt ? t('admin.support.endedAt', { time: formatDateTime(s.endedAt, locale) }) : formatDateTime(s.expiresAt, locale)}
                </td>
                <td className={`${td} text-right`}>
                  {s.active ? (
                    <span className="inline-flex flex-wrap justify-end gap-2">
                      {s.adminUserId === me ? (
                        <Button
                          size="sm"
                          onClick={() => {
                            startSupportMode({ id: s.id, restaurantId: s.restaurantId, restaurantName: s.restaurantName ?? '', expiresAt: s.expiresAt });
                            router.push(href(`/merchant/${s.restaurantId}`));
                          }}
                        >
                          {t('admin.support.open')}
                        </Button>
                      ) : null}
                      <Button size="sm" variant="outline" loading={ending === s.id} onClick={() => void end(s.id)}>
                        {t('admin.support.end')}
                      </Button>
                    </span>
                  ) : (
                    <Badge tone="neutral">{t('admin.support.closed')}</Badge>
                  )}
                </td>
              </tr>
            ))}
          </DataTable>
        </ListState>
      </div>
    </Need>
  );
}

/** Route wrapper: `?new=1&checkout=&customer=&order=` opens the new-complaint form prefilled. */
export function ComplaintsRoute() {
  const p = useSearchParams();
  return (
    <ComplaintsPage
      prefill={{
        open: p.get('new') === '1',
        checkoutId: p.get('checkout') ?? undefined,
        customerUserId: p.get('customer') ?? undefined,
        restaurantOrderId: p.get('order') ?? undefined,
      }}
    />
  );
}

/** F32: the customer's photos. They are private, so they are fetched with the session, not linked. */
function ComplaintPhotos({ complaintId, photos }: { complaintId: string; photos: { id: string; ready: boolean }[] }) {
  const t = useT();
  return (
    <Section title={t('admin.complaints.photos')}>
      <ul className="flex flex-wrap gap-3">
        {photos.map((p, i) => (
          <li key={p.id}>
            <ComplaintPhoto complaintId={complaintId} photo={p} label={t('admin.complaints.photo', { n: i + 1 })} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ComplaintPhoto({ complaintId, photo, label }: { complaintId: string; photo: { id: string; ready: boolean }; label: string }) {
  const t = useT();
  const file = useQuery({
    queryKey: [...adminKeys.complaint(complaintId), 'photo', photo.id],
    enabled: photo.ready,
    staleTime: Infinity,
    queryFn: async () =>
      (
        await api.GET('/api/v1/admin/complaints/{id}/photos/{photoId}', {
          params: { path: { id: complaintId, photoId: photo.id } },
          parseAs: 'blob',
        })
      ).data as unknown as Blob,
  });
  const [url, setUrl] = useState<string | null>(null);
  const blob = file.data;
  useEffect(() => {
    if (!blob) return;
    const next = URL.createObjectURL(blob);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address belongs to this mount and is revoked with it
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  const box =
    'flex size-40 items-center justify-center overflow-hidden rounded-md border border-border-subtle bg-surface-sunken p-2 text-center text-caption text-ink-600';
  if (!photo.ready) return <p className={box}>{t('admin.complaints.photoNotReady')}</p>;
  if (file.isError) return <p className={box}>{adminErrorMessage(t, file.error)}</p>;
  if (!url) return <Skeleton className="size-40 rounded-md" />;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block rounded-md focus-visible:outline-2 focus-visible:outline-brand-600">
      {/* eslint-disable-next-line @next/next/no-img-element -- a private picture from memory */}
      <img src={url} alt={label} className="size-40 rounded-md border border-border-subtle object-cover" />
    </a>
  );
}
