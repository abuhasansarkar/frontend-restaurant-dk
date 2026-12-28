'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileUp, Headset } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, NativeSelect, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { MenuImportFlow } from '@/components/merchant/menu-import';
import { startSupportMode } from '@/lib/api/support-session';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import {
  addressLine,
  adminErrorMessage,
  adminKeys,
  useAdmin,
  useApplication,
  useApplications,
  useMerchantDetail,
  useMerchants,
  usePlatformTerminals,
  useRestaurantDetail,
  useRestaurants,
  type AdminPosDevice,
  type ApplicationDetail,
  type SoldTerminalReport,
} from '@/lib/admin/admin';
import { formatDate, formatDateTime, formatPhone } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { useHref, useLocale, useT } from '@/i18n/client';
import { card, DataTable, Facts, FilterTabs, ListState, LoadMore, Need, Pager, ReasonDialog, SearchBox, Section, td } from './common';

const link = 'font-semibold text-brand-800 underline-offset-4 hover:underline';

// ---- AD12 all terminals ------------------------------------------------------------------------

const TERMINAL_TABS = ['', 'pending', 'verified', 'rejected', 'inactive'] as const;

/** AD12: every merchant's claimed terminals, searchable; actions live on the company page. */
function AllTerminals() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<(typeof TERMINAL_TABS)[number]>('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(q, 300);
  const list = usePlatformTerminals(debounced, status, page);
  const rows = list.data?.items ?? [];
  return (
    <Section title={t('admin.terminals.allTitle')}>
      <p className="text-body text-ink-700">{t('admin.terminals.allIntro')}</p>
      <SearchBox
        value={q}
        onChange={(v) => {
          setQ(v);
          setPage(1);
        }}
        label={t('admin.terminals.search')}
      />
      <FilterTabs
        value={status}
        options={TERMINAL_TABS}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        label={t('admin.common.status')}
        render={(v) => (v ? t(`status.posDevice.${v}`) : t('admin.common.all'))}
      />
      <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.terminals.none')}>
        <DataTable
          caption={t('admin.terminals.allTitle')}
          columns={[
            t('admin.terminals.serial'),
            t('admin.terminals.company'),
            t('admin.terminals.restaurant'),
            t('admin.terminals.connected'),
            t('admin.col.status'),
            t('admin.terminals.lastTx'),
          ]}
        >
          {rows.map((d) => (
            <tr key={d.id}>
              <th scope="row" className={`${td} font-normal`}>
                <span className="tnum font-semibold text-ink-900">{d.serialNo}</span>
                <span className="block text-caption text-ink-600">
                  {d.provider} · {d.invoiceNo}
                </span>
              </th>
              <td className={td}>
                <Link href={href(`/admin/merchants/${d.merchant.id}`)} className={link}>
                  {d.merchant.legalName}
                </Link>
                <span className="tnum block text-caption text-ink-600">CVR {d.merchant.cvr}</span>
              </td>
              <td className={td}>{d.restaurant?.name ?? '—'}</td>
              <td className={td}>{d.terminalId ? t('admin.terminals.yes', { id: d.terminalId }) : t('admin.terminals.no')}</td>
              <td className={td}>
                <StatusChip domain="posDevice" value={d.status} size="sm" />
              </td>
              <td className={`${td} tnum whitespace-nowrap`}>{d.lastTransactionAt ? formatDateTime(d.lastTransactionAt, locale) : '—'}</td>
            </tr>
          ))}
        </DataTable>
        <Pager page={page} count={rows.length} onPage={setPage} />
      </ListState>
    </Section>
  );
}

// ---- AD03 merchant applications ------------------------------------------------------------------

const APP_TABS = ['pending', 'approved', 'rejected', ''] as const;

/** `/admin/applications` (AD03): oldest pending first. */
export function ApplicationsPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [status, setStatus] = useState<(typeof APP_TABS)[number]>('pending');
  const list = useApplications(status);
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);

  return (
    <Need perm="admin.merchant.review">
      <div className="flex flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.applications')} description={t('admin.applications.intro')} />
        <FilterTabs
          value={status}
          options={APP_TABS}
          onChange={setStatus}
          label={t('admin.common.status')}
          render={(s) => (s ? t(`status.application.${s}`) : t('admin.common.all'))}
        />
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.applications.empty')}>
          <DataTable
            caption={t('nav.admin.applications')}
            columns={[
              t('admin.col.company'),
              t('admin.col.cvr'),
              t('admin.col.submitted'),
              t('admin.applications.cvrCheck'),
              t('admin.applications.terminals'),
              t('admin.col.status'),
            ]}
          >
            {rows.map((a) => {
              const bad = a.checklist.posMatches.filter((m) => m.matchResult !== 'match').length;
              return (
                <tr key={a.id} className="hover:bg-surface-sunken">
                  <th scope="row" className={td}>
                    <Link href={href(`/admin/applications/${a.id}`)} className={link}>
                      {a.merchant.legalName}
                    </Link>
                  </th>
                  <td className={`${td} tnum`}>{a.merchant.cvr}</td>
                  <td className={`${td} tnum whitespace-nowrap`}>{formatDateTime(a.submittedAt, locale)}</td>
                  <td className={td}>
                    {a.checklist.cvrVerified ? (
                      <Badge tone="success">{t('admin.applications.cvrOk')}</Badge>
                    ) : (
                      <Badge tone="warning">{t('admin.applications.cvrManual')}</Badge>
                    )}
                  </td>
                  <td className={td}>
                    {a.checklist.posMatches.length === 0 ? (
                      '—'
                    ) : bad ? (
                      <Badge tone="warning">{t('admin.applications.mismatches', { n: bad })}</Badge>
                    ) : (
                      <Badge tone="success">{t('admin.applications.allMatch', { n: a.checklist.posMatches.length })}</Badge>
                    )}
                  </td>
                  <td className={td}>
                    <StatusChip domain="application" value={a.status} size="sm" />
                  </td>
                </tr>
              );
            })}
          </DataTable>
          <LoadMore hasNext={!!list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
        </ListState>
      </div>
    </Need>
  );
}

/** `/admin/applications/[id]` (AD03): the company, the applicant, terminal matches; approve or reject. */
export function ApplicationDetailPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { id } = useParams<{ id: string }>();
  const app = useApplication(id);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const queryClient = useQueryClient();
  const back = href('/admin/applications');

  async function reject(reason: string) {
    await api.POST('/api/v1/admin/merchant-applications/{id}/reject', { params: { path: { id } }, body: { reason } });
    toast.success({ title: t('admin.applications.rejected') });
    void queryClient.invalidateQueries({ queryKey: adminKeys.applications });
  }

  return (
    <Need perm="admin.merchant.review">
      <div className="flex max-w-5xl flex-col gap-6">
        <PageHeader
          className="mb-0"
          title={app.data?.merchant.legalName ?? t('admin.applications.one')}
          breadcrumb={[{ label: t('nav.admin.applications'), href: back }, { label: app.data?.merchant.legalName ?? '…' }]}
          backHref={back}
          backLabel={t('nav.admin.applications')}
          actions={
            app.data?.status === 'pending' ? (
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setRejecting(true)}>
                  {t('admin.applications.reject')}
                </Button>
                <Button onClick={() => setApproving(true)}>{t('admin.applications.approve')}</Button>
              </div>
            ) : null
          }
        />
        {app.isPending ? (
          <Skeleton className="h-96 rounded-lg" />
        ) : app.isError ? (
          <ErrorState error={app.error} onRetry={() => void app.refetch()} className={card} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <StatusChip domain="application" value={app.data.status} />
              <span className="text-caption text-ink-600">{t('admin.applications.submitted', { date: formatDateTime(app.data.submittedAt, locale) })}</span>
            </div>
            {app.data.status !== 'pending' && app.data.reason ? (
              <Alert tone={app.data.status === 'rejected' ? 'danger' : 'info'} title={t('admin.applications.decision')}>
                {app.data.reason}
              </Alert>
            ) : null}
            <Section title={t('admin.applications.company')}>
              <Facts
                items={[
                  [t('admin.col.cvr'), `${app.data.merchant.cvr}${app.data.merchant.companyType ? ` · ${app.data.merchant.companyType}` : ''}`],
                  [
                    t('admin.applications.cvrCheck'),
                    app.data.checklist.cvrVerified ? (
                      <Badge tone="success">{t('admin.applications.cvrOk')}</Badge>
                    ) : (
                      <Badge tone="warning">{t('admin.applications.cvrManual')}</Badge>
                    ),
                  ],
                  // Typed by the applicant: what the register calls this number, to compare with.
                  ...(app.data.checklist.enteredManually && app.data.checklist.register
                    ? [
                        [
                          t('admin.applications.register'),
                          app.data.checklist.register.name ??
                            t(
                              app.data.checklist.register.result === 'not_found'
                                ? 'admin.applications.registerNotFound'
                                : 'admin.applications.registerNoAnswer',
                            ),
                        ] as [string, string],
                      ]
                    : []),
                  [t('admin.col.address'), addressLine(app.data.merchant.address) || '—'],
                  [t('admin.applications.phone'), app.data.merchant.companyPhone ? formatPhone(app.data.merchant.companyPhone) : '—'],
                  [t('admin.applications.email'), app.data.merchant.contactEmail],
                  [t('admin.applications.bank'), app.data.merchant.bankAccountProvided ? t('admin.applications.bankYes') : t('admin.applications.bankNo')],
                  [t('admin.applications.terms'), app.data.terms ? `${app.data.terms.version} · ${formatDate(app.data.terms.acceptedAt, locale)}` : '—'],
                ]}
              />
            </Section>
            <Section title={t('admin.applications.applicant')}>
              <Facts
                items={[
                  [t('admin.col.name'), app.data.applicant.name || '—'],
                  [t('admin.applications.email'), app.data.applicant.email],
                  [t('admin.applications.phone'), app.data.applicant.phone ? formatPhone(app.data.applicant.phone) : '—'],
                ]}
              />
            </Section>
            <Section title={t('admin.applications.terminals')}>
              {app.data.posDevices.length === 0 ? (
                <p className="text-body text-ink-700">{t('admin.applications.noTerminals')}</p>
              ) : (
                <DataTable
                  caption={t('admin.applications.terminals')}
                  columns={[
                    t('admin.col.serial'),
                    t('admin.col.invoice'),
                    t('admin.applications.matchNow'),
                    t('admin.applications.matchAtClaim'),
                    t('admin.col.status'),
                  ]}
                >
                  {app.data.posDevices.map((d) => (
                    <tr key={d.id}>
                      <th scope="row" className={`${td} tnum font-semibold`}>
                        {d.serialNo}
                      </th>
                      <td className={`${td} tnum`}>{d.invoiceNo ?? '—'}</td>
                      <td className={td}>
                        <StatusChip domain="posMatch" value={d.currentMatch} size="sm" />
                      </td>
                      <td className={td}>
                        <StatusChip domain="posMatch" value={d.matchAtClaim} size="sm" />
                      </td>
                      <td className={td}>
                        <StatusChip domain="posDevice" value={d.status} size="sm" />
                        {d.statusReason ? <p className="mt-1 text-caption text-ink-600">{d.statusReason}</p> : null}
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
            </Section>
            <ApproveDialog app={app.data} open={approving} onOpenChange={setApproving} />
            <ReasonDialog
              open={rejecting}
              onOpenChange={setRejecting}
              title={t('admin.applications.rejectTitle')}
              body={t('admin.applications.rejectBody')}
              confirmLabel={t('admin.applications.reject')}
              danger
              onConfirm={reject}
              errors={{ APPLICATION_NOT_PENDING: 'admin.applications.notPending' }}
            />
          </>
        )}
      </div>
    </Need>
  );
}

function ApproveDialog({ app, open, onOpenChange }: { app: ApplicationDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [note, setNote] = useState('');
  const [manualCvr, setManualCvr] = useState(false);
  const [rejectIds, setRejectIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = app.posDevices.filter((d) => d.status === 'pending');
  const mismatch = pending.some((d) => !rejectIds.includes(d.id) && d.currentMatch !== 'match');
  const noteMissing = mismatch && !note.trim();
  const cvrMissing = !app.checklist.cvrVerified && !manualCvr;

  async function approve() {
    setError(null);
    if (cvrMissing) return setError(t('admin.applications.needManualCvr'));
    if (noteMissing) return setError(t('admin.applications.needNote'));
    setBusy(true);
    try {
      await api.POST('/api/v1/admin/merchant-applications/{id}/approve', {
        params: { path: { id: app.id } },
        body: { note: note.trim() || undefined, cvrVerifiedManually: manualCvr || undefined, rejectPosDeviceIds: rejectIds.length ? rejectIds : undefined },
      });
      toast.success({ title: t('admin.applications.approved') });
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: adminKeys.applications });
    } catch (e) {
      setError(
        adminErrorMessage(t, e, {
          CVR_NOT_VERIFIED: 'admin.applications.needManualCvr',
          NOTE_REQUIRED: 'admin.applications.needNote',
          NO_POS_DEVICE: 'admin.applications.noPos',
          APPLICATION_NOT_PENDING: 'admin.applications.notPending',
        }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t('admin.applications.approveTitle', { name: app.merchant.legalName })}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button loading={busy} onClick={() => void approve()}>
              {t('admin.applications.approve')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-body text-ink-800">{t('admin.applications.approveBody')}</p>
          {!app.checklist.cvrVerified ? (
            <Checkbox label={t('admin.applications.manualCvr')} checked={manualCvr} onCheckedChange={(v) => setManualCvr(v === true)} />
          ) : null}
          {pending.length ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-caption font-semibold text-ink-900">{t('admin.applications.rejectTerminals')}</legend>
              {pending.map((d) => (
                <Checkbox
                  key={d.id}
                  label={`${d.serialNo} · ${t(`status.posMatch.${d.currentMatch as 'match'}`)}`}
                  checked={rejectIds.includes(d.id)}
                  onCheckedChange={(v) => setRejectIds((ids) => (v === true ? [...ids, d.id] : ids.filter((x) => x !== d.id)))}
                />
              ))}
            </fieldset>
          ) : null}
          <Field
            label={t('admin.applications.note')}
            hint={mismatch ? t('admin.applications.noteHint') : undefined}
            required={mismatch}
            optionalText={t('common.optional')}
          >
            <Textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <FormError message={error} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---- AD04 merchants ------------------------------------------------------------------------------

const MERCHANT_STATUSES = ['', 'applied', 'verified', 'suspended', 'rejected'] as const;

/** `/admin/merchants` (AD04). */
export function MerchantsPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<(typeof MERCHANT_STATUSES)[number]>('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(q, 300);
  const list = useMerchants(debounced, status, page);
  const rows = list.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('nav.admin.merchants')} />
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox value={q} onChange={(v) => (setQ(v), setPage(1))} label={t('admin.merchants.search')} />
        <StatusSelect value={status} options={MERCHANT_STATUSES} domain="merchant" onChange={(v) => (setStatus(v), setPage(1))} />
      </div>
      <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.common.noResults')}>
        <DataTable
          caption={t('nav.admin.merchants')}
          columns={[
            t('admin.col.company'),
            t('admin.col.cvr'),
            t('admin.col.city'),
            t('admin.merchants.restaurants'),
            t('admin.col.created'),
            t('admin.col.status'),
          ]}
          numeric={[3]}
        >
          {rows.map((m) => (
            <tr key={m.id} className="hover:bg-surface-sunken">
              <th scope="row" className={td}>
                <Link href={href(`/admin/merchants/${m.id}`)} className={link}>
                  {m.legalName}
                </Link>
              </th>
              <td className={`${td} tnum`}>{m.cvr}</td>
              <td className={td}>{m.address.city ?? '—'}</td>
              <td className={`${td} tnum text-right`}>{m.restaurants ?? 0}</td>
              <td className={`${td} tnum`}>{formatDate(m.createdAt, locale)}</td>
              <td className={td}>
                <StatusChip domain="merchant" value={m.status} size="sm" />
              </td>
            </tr>
          ))}
        </DataTable>
        <Pager page={page} count={rows.length} onPage={setPage} />
      </ListState>
    </div>
  );
}

function StatusSelect<T extends string>({
  value,
  options,
  domain,
  onChange,
}: {
  value: T;
  options: readonly T[];
  domain: 'merchant' | 'restaurant';
  onChange: (v: T) => void;
}) {
  const t = useT();
  return (
    <label className="flex flex-col gap-1 text-caption font-semibold text-ink-800">
      {t('admin.common.status')}
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((s) => (
          <option key={s} value={s}>
            {s ? t(`status.${domain}.${s}` as 'status.merchant.verified') : t('admin.common.all')}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}

/** `/admin/merchants/[id]` (AD04): restaurants, team, terminals; suspend or reinstate (super). */
export function MerchantDetailPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { id } = useParams<{ id: string }>();
  const { can } = useAdmin();
  const queryClient = useQueryClient();
  const m = useMerchantDetail(id);
  const [action, setAction] = useState<'suspend' | 'reinstate' | null>(null);
  const [device, setDevice] = useState<{ d: AdminPosDevice; active: boolean } | null>(null);
  const back = href('/admin/merchants');
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: adminKeys.merchant(id) });
    void queryClient.invalidateQueries({ queryKey: adminKeys.merchants });
  };

  async function changeStatus(reason: string) {
    if (action === 'suspend') await api.POST('/api/v1/admin/merchants/{id}/suspend', { params: { path: { id } }, body: { reason } });
    else await api.POST('/api/v1/admin/merchants/{id}/reinstate', { params: { path: { id } }, body: { reason } });
    toast.success({ title: t(action === 'suspend' ? 'admin.merchants.suspended' : 'admin.merchants.reinstated') });
    refresh();
  }

  async function changeDevice(reason: string) {
    if (!device) return;
    const path = { path: { id: device.d.id } };
    if (device.active) await api.POST('/api/v1/admin/pos-devices/{id}/reactivate', { params: path, body: { reason } });
    else await api.POST('/api/v1/admin/pos-devices/{id}/deactivate', { params: path, body: { reason } });
    toast.success({ title: t(device.active ? 'admin.terminals.reactivated' : 'admin.terminals.deactivated') });
    refresh();
  }

  const restaurantName = (rid: string | null) => m.data?.restaurants.find((r) => r.id === rid)?.name ?? '—';

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={m.data?.legalName ?? t('nav.admin.merchants')}
        breadcrumb={[{ label: t('nav.admin.merchants'), href: back }, { label: m.data?.legalName ?? '…' }]}
        backHref={back}
        backLabel={t('nav.admin.merchants')}
        actions={
          m.data && can('admin.merchant.suspend') ? (
            m.data.status === 'verified' ? (
              <Button variant="danger" onClick={() => setAction('suspend')}>
                {t('admin.merchants.suspend')}
              </Button>
            ) : m.data.status === 'suspended' ? (
              <Button onClick={() => setAction('reinstate')}>{t('admin.merchants.reinstate')}</Button>
            ) : null
          ) : null
        }
      />
      {m.isPending ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : m.isError ? (
        <ErrorState error={m.error} onRetry={() => void m.refetch()} className={card} />
      ) : (
        <>
          <Section title={t('admin.applications.company')} actions={<StatusChip domain="merchant" value={m.data.status} />}>
            <Facts
              items={[
                [t('admin.col.cvr'), `${m.data.cvr}${m.data.cvrVerified ? '' : ` (${t('admin.applications.cvrManual')})`}`],
                [t('admin.col.address'), addressLine(m.data.address) || '—'],
                [t('admin.col.created'), formatDate(m.data.createdAt, locale)],
              ]}
            />
          </Section>
          <Section title={t('admin.merchants.restaurants')}>
            {m.data.restaurants.length === 0 ? (
              <p className="text-body text-ink-700">{t('admin.merchants.noRestaurants')}</p>
            ) : (
              <ul className="divide-y divide-border-subtle">
                {m.data.restaurants.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-3">
                    <Link href={href(`/admin/restaurants/${r.id}`)} className={link}>
                      {r.name}
                    </Link>
                    <StatusChip domain="restaurant" value={r.status} size="sm" />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title={t('admin.merchants.team')}>
            <DataTable
              caption={t('admin.merchants.team')}
              columns={[t('admin.col.name'), t('admin.applications.email'), t('admin.merchants.roles'), t('admin.col.status')]}
            >
              {m.data.members.map((u) => (
                <tr key={u.membershipId}>
                  <th scope="row" className={`${td} font-semibold`}>
                    {u.name ?? (u.kind === 'device' ? t('admin.merchants.device') : '—')}
                    {u.isOwner ? (
                      <Badge tone="neutral" className="ml-2">
                        {t('role.owner')}
                      </Badge>
                    ) : null}
                  </th>
                  <td className={td}>{u.email ?? '—'}</td>
                  <td className={td}>
                    {u.roles.length ? u.roles.map((r) => `${t(`role.${r.role}` as 'role.owner')} · ${restaurantName(r.restaurantId)}`).join(', ') : '—'}
                  </td>
                  <td className={td}>
                    <StatusChip domain="membership" value={u.status} size="sm" />
                  </td>
                </tr>
              ))}
            </DataTable>
          </Section>
          <Section title={t('nav.admin.terminals')}>
            {m.data.posDevices.length === 0 ? (
              <p className="text-body text-ink-700">{t('admin.applications.noTerminals')}</p>
            ) : (
              <DataTable
                caption={t('nav.admin.terminals')}
                columns={[t('admin.col.serial'), t('admin.terminals.restaurant'), t('admin.terminals.connected'), t('admin.col.status'), '']}
              >
                {m.data.posDevices.map((d) => (
                  <tr key={d.id}>
                    <th scope="row" className={`${td} tnum font-semibold`}>
                      {d.serialNo}
                    </th>
                    <td className={td}>{restaurantName(d.restaurantId)}</td>
                    <td className={td}>{d.terminalId ? t('admin.terminals.yes', { id: d.terminalId }) : t('admin.terminals.no')}</td>
                    <td className={td}>
                      <StatusChip domain="posDevice" value={d.status} size="sm" />
                      {d.statusReason ? <p className="mt-1 text-caption text-ink-600">{d.statusReason}</p> : null}
                    </td>
                    <td className={`${td} text-right`}>
                      {can('admin.merchant.review') && d.status === 'verified' ? (
                        <Button size="sm" variant="outline" onClick={() => setDevice({ d, active: false })}>
                          {t('admin.terminals.deactivate')}
                        </Button>
                      ) : can('admin.merchant.review') && d.status === 'inactive' ? (
                        <Button size="sm" variant="outline" onClick={() => setDevice({ d, active: true })}>
                          {t('admin.terminals.reactivate')}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </DataTable>
            )}
          </Section>
          <ReasonDialog
            open={action !== null}
            onOpenChange={(o) => !o && setAction(null)}
            title={t(action === 'reinstate' ? 'admin.merchants.reinstateTitle' : 'admin.merchants.suspendTitle', { name: m.data.legalName })}
            body={t(action === 'reinstate' ? 'admin.merchants.reinstateBody' : 'admin.merchants.suspendBody')}
            confirmLabel={t(action === 'reinstate' ? 'admin.merchants.reinstate' : 'admin.merchants.suspend')}
            danger={action === 'suspend'}
            onConfirm={changeStatus}
          />
          <ReasonDialog
            open={device !== null}
            onOpenChange={(o) => !o && setDevice(null)}
            title={t(device?.active ? 'admin.terminals.reactivateTitle' : 'admin.terminals.deactivateTitle', { serial: device?.d.serialNo ?? '' })}
            body={device?.active ? undefined : t('admin.terminals.deactivateBody')}
            confirmLabel={t(device?.active ? 'admin.terminals.reactivate' : 'admin.terminals.deactivate')}
            onConfirm={changeDevice}
          />
        </>
      )}
    </div>
  );
}

// ---- AD05 restaurants ----------------------------------------------------------------------------

const RESTAURANT_STATUSES = ['', 'draft', 'live', 'paused', 'suspended'] as const;

/** `/admin/restaurants` (AD05). */
export function RestaurantsPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<(typeof RESTAURANT_STATUSES)[number]>('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(q, 300);
  const list = useRestaurants(debounced, status, page);
  const rows = list.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('nav.admin.restaurants')} />
      <div className="flex flex-wrap items-end gap-3">
        <SearchBox value={q} onChange={(v) => (setQ(v), setPage(1))} label={t('admin.restaurants.search')} />
        <StatusSelect value={status} options={RESTAURANT_STATUSES} domain="restaurant" onChange={(v) => (setStatus(v), setPage(1))} />
      </div>
      <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.common.noResults')}>
        <DataTable
          caption={t('nav.admin.restaurants')}
          columns={[t('admin.col.restaurant'), t('admin.col.company'), t('admin.col.city'), t('admin.col.created'), t('admin.col.status')]}
        >
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-surface-sunken">
              <th scope="row" className={td}>
                <Link href={href(`/admin/restaurants/${r.id}`)} className={link}>
                  {r.name}
                </Link>
              </th>
              <td className={td}>
                <Link href={href(`/admin/merchants/${r.merchant.id}`)} className="text-ink-800 underline-offset-4 hover:underline">
                  {r.merchant.legalName}
                </Link>
              </td>
              <td className={td}>{r.city ?? '—'}</td>
              <td className={`${td} tnum`}>{formatDate(r.createdAt, locale)}</td>
              <td className={td}>
                <StatusChip domain="restaurant" value={r.status} size="sm" />
              </td>
            </tr>
          ))}
        </DataTable>
        <Pager page={page} count={rows.length} onPage={setPage} />
      </ListState>
    </div>
  );
}

/** `/admin/restaurants/[id]` (AD05): profile, 30-day counts, support sessions; start one (support). */
export function RestaurantDetailPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { can } = useAdmin();
  const queryClient = useQueryClient();
  const r = useRestaurantDetail(id);
  const [starting, setStarting] = useState(false);
  const back = href('/admin/restaurants');

  async function start(reason: string) {
    const res = await api.POST('/api/v1/admin/support-sessions', { body: { restaurantId: id, reason } });
    const session = res.data as unknown as { id: string; expiresAt: string };
    toast.success({ title: t('admin.support.started') });
    void queryClient.invalidateQueries({ queryKey: adminKeys.restaurant(id) });
    void queryClient.invalidateQueries({ queryKey: adminKeys.supportSessions });
    // F21: open the restaurant's screens in this tab, with the session's header on its routes.
    startSupportMode({ id: session.id, restaurantId: id, restaurantName: r.data?.restaurant.name ?? '', expiresAt: session.expiresAt });
    router.push(href(`/merchant/${id}`));
  }

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={r.data?.restaurant.name ?? t('nav.admin.restaurants')}
        breadcrumb={[{ label: t('nav.admin.restaurants'), href: back }, { label: r.data?.restaurant.name ?? '…' }]}
        backHref={back}
        backLabel={t('nav.admin.restaurants')}
        actions={
          <div className="flex flex-wrap gap-2">
            {r.data && can('admin.merchant.review') ? (
              <Button asChild variant="outline">
                <Link href={href(`/admin/menu-import?restaurant=${id}`)}>{t('nav.admin.menuImport')}</Link>
              </Button>
            ) : null}
            {r.data && can('admin.support.session') ? (
              <Button onClick={() => setStarting(true)}>
                <Headset aria-hidden />
                {t('admin.support.start')}
              </Button>
            ) : null}
          </div>
        }
      />
      {r.isPending ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : r.isError ? (
        <ErrorState error={r.error} onRetry={() => void r.refetch()} className={card} />
      ) : (
        <>
          <Section title={t('admin.restaurants.profile')} actions={<StatusChip domain="restaurant" value={r.data.restaurant.status} />}>
            <Facts
              items={[
                [
                  t('admin.col.company'),
                  <Link key="m" href={href(`/admin/merchants/${r.data.merchant.id}`)} className={link}>
                    {r.data.merchant.legalName} · CVR {r.data.merchant.cvr}
                  </Link>,
                ],
                [t('admin.col.address'), addressLine(r.data.restaurant.address) || '—'],
                [t('admin.applications.phone'), r.data.restaurant.phone ? formatPhone(r.data.restaurant.phone) : '—'],
                [
                  t('admin.restaurants.services'),
                  [r.data.restaurant.deliveryEnabled && t('admin.restaurants.delivery'), r.data.restaurant.pickupEnabled && t('admin.restaurants.pickup')]
                    .filter(Boolean)
                    .join(' · ') || '—',
                ],
                [t('admin.restaurants.prep'), t('admin.restaurants.minutes', { n: r.data.restaurant.currentPrepMinutes })],
                [
                  t('admin.restaurants.pause'),
                  r.data.restaurant.pausedUntil
                    ? `${formatDateTime(r.data.restaurant.pausedUntil, locale)}${r.data.restaurant.pauseReason ? ` · ${r.data.restaurant.pauseReason}` : ''}`
                    : '—',
                ],
                [t('admin.restaurants.menuItems'), r.data.menuItems],
                [t('admin.restaurants.zones'), r.data.activeZones],
              ]}
            />
          </Section>
          <Section title={t('admin.restaurants.orders')}>
            <Facts
              className="sm:grid-cols-5"
              items={[
                [t('admin.restaurants.today'), r.data.orders.today],
                [t('admin.restaurants.waiting'), r.data.orders.waitingNow],
                [t('admin.restaurants.last30'), r.data.orders.last30Days],
                [t('admin.restaurants.completed30'), r.data.orders.completed30Days],
                [t('admin.restaurants.lost30'), r.data.orders.lost30Days],
              ]}
            />
            {r.data.openComplaints ? (
              <Link href={href('/admin/complaints')} className={link}>
                {t('admin.restaurants.complaints', { n: r.data.openComplaints })}
              </Link>
            ) : null}
          </Section>
          <Section title={t('nav.admin.supportSessions')}>
            {r.data.activeSupportSessions.length === 0 ? (
              <p className="text-body text-ink-700">{t('admin.support.noneActive')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {r.data.activeSupportSessions.map((s) => (
                  <li key={s.id} className="text-body text-ink-800">
                    {t('admin.support.until', { time: formatDateTime(s.expiresAt, locale) })} · {s.reason}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <ReasonDialog
            open={starting}
            onOpenChange={setStarting}
            title={t('admin.support.startTitle', { name: r.data.restaurant.name })}
            body={t('admin.support.startBody')}
            confirmLabel={t('admin.support.start')}
            onConfirm={start}
          />
        </>
      )}
    </div>
  );
}

// ---- AD12 sold terminals -------------------------------------------------------------------------

/** `/admin/terminals` (AD12): import the list of terminals we sold (CSV); terminals per merchant are on the merchant page. */
export function TerminalsPage() {
  const t = useT();
  const { can } = useAdmin();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [report, setReport] = useState<SoldTerminalReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(f: File | undefined) {
    setReport(null);
    setError(null);
    if (!f) return;
    setFile({ name: f.name, text: (await f.text()).replace(/^﻿/, '') });
  }

  async function send(dryRun: boolean) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.POST('/api/v1/admin/sold-terminals/import', {
        params: { query: { dryRun: String(dryRun) as never } },
        body: file.text as never,
        headers: { 'content-type': 'text/csv' },
        bodySerializer: (b: unknown) => b as string,
      });
      setReport(data as unknown as SoldTerminalReport);
      if (!dryRun) toast.success({ title: t('admin.terminals.imported') });
    } catch (e) {
      if (isApiError(e) && e.code === 'IMPORT_HAS_ERRORS')
        setReport({ ...(e.problem as unknown as SoldTerminalReport), dryRun: true, changes: [], batchId: null });
      else
        setError(
          adminErrorMessage(t, e, {
            CSV_EMPTY: 'admin.terminals.csvEmpty',
            CSV_MISSING_COLUMN: 'admin.terminals.csvColumns',
            CSV_TOO_LARGE: 'admin.terminals.csvLarge',
          }),
        );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Need perm="admin.merchant.read">
      <div className="flex max-w-5xl flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.terminals')} description={t('admin.terminals.intro')} />
        <AllTerminals />
        {can('admin.merchant.review') ? (
          <>
            <Section title={t('admin.terminals.importTitle')}>
              <p className="text-body text-ink-700">{t('admin.terminals.format')}</p>
              <code className="rounded-md bg-surface-sunken p-3 text-caption text-ink-800">serial_no,invoice_no,sold_to_cvr,sold_at,provider</code>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label={t('admin.terminals.choose')}
                  id="terminals-file"
                  onChange={(e) => void load(e.target.files?.[0])}
                />
                <Button variant="outline" onClick={() => inputRef.current?.click()}>
                  <FileUp aria-hidden />
                  {t('admin.terminals.choose')}
                </Button>
                <span className="text-body text-ink-700">{file?.name ?? t('admin.terminals.noFile')}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" disabled={!file} loading={busy && !report} onClick={() => void send(true)}>
                  {t('admin.terminals.check')}
                </Button>
                <Button
                  disabled={!report?.dryRun || report.totals.errors > 0 || report.totals.created + report.totals.updated === 0}
                  loading={busy && !!report}
                  onClick={() => void send(false)}
                >
                  {t('admin.terminals.import')}
                </Button>
              </div>
              <FormError message={error} />
            </Section>
            {report ? (
              <Section title={report.dryRun ? t('admin.terminals.preview') : t('admin.terminals.done')}>
                <Facts
                  className="sm:grid-cols-5"
                  items={[
                    [t('admin.terminals.rows'), report.totals.rows],
                    [t('admin.terminals.created'), report.totals.created],
                    [t('admin.terminals.updated'), report.totals.updated],
                    [t('admin.terminals.unchanged'), report.totals.unchanged],
                    [t('admin.terminals.errors'), report.totals.errors],
                  ]}
                />
                {report.errors.length ? (
                  <Alert tone="danger" title={t('admin.terminals.fix')}>
                    <ul className="list-disc pl-5">
                      {report.errors.map((e) => (
                        <li key={e.line}>{t('admin.terminals.line', { line: e.line, message: e.message })}</li>
                      ))}
                    </ul>
                  </Alert>
                ) : null}
                {report.changes.length ? (
                  <DataTable
                    caption={t('admin.terminals.preview')}
                    columns={[t('admin.terminals.lineCol'), t('admin.col.serial'), t('admin.terminals.change'), t('admin.col.invoice'), t('admin.col.cvr')]}
                  >
                    {report.changes.map((c) => (
                      <tr key={c.line}>
                        <td className={`${td} tnum`}>{c.line}</td>
                        <th scope="row" className={`${td} tnum font-semibold`}>
                          {c.serialNo}
                        </th>
                        <td className={td}>
                          <Badge tone={c.change === 'created' ? 'success' : 'warning'}>{t(`admin.terminals.${c.change}`)}</Badge>
                        </td>
                        <td className={`${td} tnum`}>{c.after.invoiceNo}</td>
                        <td className={`${td} tnum`}>{c.after.soldToCvr ?? '—'}</td>
                      </tr>
                    ))}
                  </DataTable>
                ) : null}
              </Section>
            ) : null}
            <Alert tone="info">{t('admin.terminals.perMerchant')}</Alert>
          </>
        ) : null}
      </div>
    </Need>
  );
}

// ---- AD13 menu import ------------------------------------------------------------------------------

/** `/admin/menu-import?restaurant=` (AD13): the onboarding team imports a menu for a restaurant. */
export function AdminMenuImportPage({ initial }: { initial: string | null }) {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const [q, setQ] = useState('');
  const debounced = useDebounced(q, 300);
  const found = useRestaurants(debounced, '', 1);
  const chosen = useRestaurantDetail(initial ?? '');

  const header = (
    <PageHeader
      className="mb-0"
      title={t('nav.admin.menuImport')}
      description={initial && chosen.data ? chosen.data.restaurant.name : t('admin.menuImport.intro')}
    />
  );

  return (
    <Need perm="admin.merchant.review">
      {initial && chosen.data ? (
        <div className="flex flex-col gap-4">
          <Button variant="link" className="self-start" onClick={() => router.replace(href('/admin/menu-import'))}>
            {t('admin.menuImport.other')}
          </Button>
          <MenuImportFlow key={initial} rid={initial} admin header={header} menuHref={null} />
        </div>
      ) : (
        <div className="flex max-w-3xl flex-col gap-6">
          {header}
          {initial && chosen.isPending ? <Skeleton className="h-20 rounded-lg" /> : null}
          <SearchBox value={q} onChange={setQ} label={t('admin.restaurants.search')} />
          {debounced.trim().length >= 2 ? (
            <ListState query={found} empty={(found.data ?? []).length === 0} emptyTitle={t('admin.common.noResults')}>
              <ul className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-border-subtle bg-surface shadow-e1">
                {(found.data ?? []).map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => router.replace(href(`/admin/menu-import?restaurant=${r.id}`))}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-brand-600"
                    >
                      <span className="flex flex-col">
                        <span className="font-semibold text-ink-900">{r.name}</span>
                        <span className="text-caption text-ink-600">{r.merchant.legalName}</span>
                      </span>
                      <StatusChip domain="restaurant" value={r.status} size="sm" />
                    </button>
                  </li>
                ))}
              </ul>
            </ListState>
          ) : (
            <p className="text-body text-ink-600">{t('admin.menuImport.pick')}</p>
          )}
        </div>
      )}
    </Need>
  );
}

/** Route wrapper: `?restaurant=` picks the restaurant. */
export function AdminMenuImportRoute() {
  const restaurant = useSearchParams().get('restaurant');
  return <AdminMenuImportPage initial={restaurant} />;
}
