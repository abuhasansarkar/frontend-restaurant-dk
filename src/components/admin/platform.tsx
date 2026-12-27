'use client';

import Link from 'next/link';
import { PushToggle } from '@/components/shell/push-toggle';
import { Fragment, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, RotateCcw, Send, UserPlus } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox, Switch } from '@/components/ui/checkbox';
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { api, API_URL } from '@/lib/api/client';
import { toApiError } from '@/lib/api/errors';
import type { AdminRole } from '@/lib/auth/session';
import { cn } from '@/lib/cn';
import { formatDateTime, formatMoney } from '@/lib/format';
import {
  adminErrorMessage,
  adminKeys,
  shortId,
  useAdmin,
  useAdminInvites,
  useAdminUsers,
  useAuditLog,
  useOutbox,
  usePaymentAccounts,
  usePaymentSessions,
  useSettings,
  useStatements,
  useTemplate,
  useTemplates,
  type AdminInvite,
  type AdminUser,
  type AppSetting,
  type AuditFilter,
  type Channel,
  type OutboxEvent,
} from '@/lib/admin/admin';
import { useHref, useLocale, useT } from '@/i18n/client';
import { card, DataTable, FilterTabs, InputError, ListState, LoadMore, Need, Pager, ReasonDialog, Section, td } from './common';

// ---- SA02 admin users ----------------------------------------------------------------------------

const ROLES: AdminRole[] = ['super', 'support', 'sales'];

/** `/admin/admins` (SA02, super): who has admin access, with which role. */
export function AdminUsersPage() {
  const t = useT();
  const locale = useLocale();
  const { userId } = useAdmin();
  const queryClient = useQueryClient();
  const list = useAdminUsers();
  const rows = list.data ?? [];
  const [change, setChange] = useState<{ user: AdminUser; role: AdminRole } | null>(null);
  const [revoke, setRevoke] = useState<AdminUser | null>(null);
  const [inviting, setInviting] = useState(false);
  const errors = { CANNOT_CHANGE_SELF: 'admin.admins.self', LAST_SUPER_ADMIN: 'admin.admins.lastSuper', ROLE_UNCHANGED: 'admin.admins.sameRole' } as const;

  async function setRole(reason: string) {
    if (!change) return;
    const { data } = await api.PATCH('/api/v1/admin/admin-users/{userId}', {
      params: { path: { userId: change.user.userId } },
      body: { role: change.role, reason },
    });
    queryClient.setQueryData(adminKeys.adminUsers, data!.items);
    toast.success({ title: t('admin.admins.changed') });
  }

  async function remove(reason: string) {
    if (!revoke) return;
    await api.POST('/api/v1/admin/admin-users/{userId}/revoke', { params: { path: { userId: revoke.userId } }, body: { reason } });
    void queryClient.invalidateQueries({ queryKey: adminKeys.adminUsers });
    toast.success({ title: t('admin.admins.revoked') });
  }

  return (
    <Need perm="admin.user.manage">
      <div className="flex max-w-5xl flex-col gap-6">
        <PageHeader
          className="mb-0"
          title={t('nav.admin.admins')}
          description={t('admin.admins.intro')}
          actions={
            <Button onClick={() => setInviting(true)}>
              <UserPlus aria-hidden />
              {t('admin.admins.invite')}
            </Button>
          }
        />
        <PendingInvites />
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.common.noResults')}>
          <DataTable
            caption={t('nav.admin.admins')}
            columns={[t('admin.col.name'), t('admin.applications.email'), t('admin.admins.role'), t('admin.customers.lastLogin'), '']}
          >
            {rows.map((u) => (
              <tr key={u.userId}>
                <th scope="row" className={`${td} font-semibold`}>
                  {u.name ?? '—'}
                  {u.userId === userId ? (
                    <Badge tone="neutral" className="ml-2">
                      {t('admin.complaints.you')}
                    </Badge>
                  ) : null}
                </th>
                <td className={td}>{u.email ?? '—'}</td>
                <td className={td}>
                  <NativeSelect
                    aria-label={t('admin.admins.roleFor', { name: u.name ?? u.email ?? '' })}
                    value={u.role}
                    disabled={u.userId === userId}
                    onChange={(e) => setChange({ user: u, role: e.target.value as AdminRole })}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {t(`role.${r}`)}
                      </option>
                    ))}
                  </NativeSelect>
                </td>
                <td className={`${td} tnum`}>{u.lastLoginAt ? formatDateTime(u.lastLoginAt, locale) : '—'}</td>
                <td className={`${td} text-right`}>
                  {u.userId !== userId ? (
                    <Button size="sm" variant="outline" onClick={() => setRevoke(u)}>
                      {t('admin.admins.revoke')}
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </DataTable>
        </ListState>
        <div className="flex flex-col gap-2">
          <h2 className="text-h3 font-bold text-ink-900">{t('admin.admins.rolesTitle')}</h2>
          <ul className="list-disc pl-5 text-body text-ink-800">
            {ROLES.map((r) => (
              <li key={r}>
                <span className="font-semibold">{t(`role.${r}`)}:</span> {t(`admin.admins.roleInfo.${r}`)}
              </li>
            ))}
          </ul>
        </div>
        <ReasonDialog
          open={change !== null}
          onOpenChange={(o) => !o && setChange(null)}
          title={t('admin.admins.changeTitle', { name: change?.user.name ?? change?.user.email ?? '', role: change ? t(`role.${change.role}`) : '' })}
          confirmLabel={t('admin.admins.change')}
          onConfirm={setRole}
          errors={errors}
        />
        <ReasonDialog
          open={revoke !== null}
          onOpenChange={(o) => !o && setRevoke(null)}
          title={t('admin.admins.revokeTitle', { name: revoke?.name ?? revoke?.email ?? '' })}
          body={t('admin.admins.revokeBody')}
          confirmLabel={t('admin.admins.revoke')}
          danger
          onConfirm={remove}
          errors={errors}
        />
        <InviteDialog open={inviting} onOpenChange={setInviting} />
      </div>
    </Need>
  );
}

const INVITE_ERRORS = {
  ALREADY_ADMIN: 'admin.admins.alreadyAdmin',
  INVITE_PENDING: 'admin.admins.invitePending',
  INVITE_NOT_PENDING: 'admin.admins.inviteNotPending',
} as const;

/** SA02: invite by email. The invitee sets up TOTP and a password from the emailed link. */
function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AdminRole>('support');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [lang, setLang] = useState<'da' | 'en'>('da');

  function change(o: boolean) {
    if (!o) {
      setEmail('');
      setRole('support');
      setFirstName('');
      setLastName('');
      setLang('da');
    }
    onOpenChange(o);
  }

  async function send(reason: string) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new InputError(t('admin.admins.emailInvalid'));
    await api.POST('/api/v1/admin/admin-invites', {
      body: {
        email: email.trim(),
        role,
        locale: lang,
        reason,
        ...(firstName.trim() ? { firstName: firstName.trim() } : {}),
        ...(lastName.trim() ? { lastName: lastName.trim() } : {}),
      },
    });
    void queryClient.invalidateQueries({ queryKey: adminKeys.adminInvites });
    toast.success({ title: t('admin.admins.invited', { email: email.trim() }) });
  }

  return (
    <ReasonDialog
      open={open}
      onOpenChange={change}
      title={t('admin.admins.inviteTitle')}
      body={t('admin.admins.inviteBody')}
      confirmLabel={t('admin.admins.sendInvite')}
      onConfirm={send}
      errors={INVITE_ERRORS}
    >
      <Field label={t('admin.applications.email')} required>
        <Input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('admin.admins.firstName')}>
          <Input value={firstName} maxLength={100} onChange={(e) => setFirstName(e.target.value)} />
        </Field>
        <Field label={t('admin.admins.lastName')}>
          <Input value={lastName} maxLength={100} onChange={(e) => setLastName(e.target.value)} />
        </Field>
        <Field label={t('admin.admins.role')}>
          <NativeSelect value={role} onChange={(e) => setRole(e.target.value as AdminRole)}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`role.${r}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('admin.admins.emailLanguage')}>
          <NativeSelect value={lang} onChange={(e) => setLang(e.target.value as 'da' | 'en')}>
            <option value="da">Dansk</option>
            <option value="en">English</option>
          </NativeSelect>
        </Field>
      </div>
    </ReasonDialog>
  );
}

/** SA02: invitations not accepted yet; send again or withdraw. */
function PendingInvites() {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const list = useAdminInvites();
  const [withdraw, setWithdraw] = useState<AdminInvite | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = list.data ?? [];
  if (list.isPending || rows.length === 0) return null;

  async function resend(inv: AdminInvite) {
    setBusy(inv.id);
    try {
      await api.POST('/api/v1/admin/admin-invites/{id}/resend', { params: { path: { id: inv.id } } });
      toast.success({ title: t('admin.admins.resent', { email: inv.email }) });
      void queryClient.invalidateQueries({ queryKey: adminKeys.adminInvites });
    } catch (e) {
      toast.error({ title: adminErrorMessage(t, e, INVITE_ERRORS) });
    } finally {
      setBusy(null);
    }
  }

  async function revoke(reason: string) {
    if (!withdraw) return;
    await api.POST('/api/v1/admin/admin-invites/{id}/revoke', { params: { path: { id: withdraw.id } }, body: { reason } });
    void queryClient.invalidateQueries({ queryKey: adminKeys.adminInvites });
    toast.success({ title: t('admin.admins.withdrawn') });
  }

  return (
    <Section title={t('admin.admins.pendingTitle', { count: rows.length })}>
      <ul className="divide-y divide-border-subtle">
        {rows.map((inv) => (
          <li key={inv.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="flex flex-col">
              <span className="font-semibold text-ink-900">
                {inv.name ? `${inv.name} · ` : ''}
                {inv.email}
              </span>
              <span className="tnum text-caption text-ink-600">
                {t(`role.${inv.role}`)} · {t('admin.admins.expires', { at: formatDateTime(inv.expiresAt, locale) })}
              </span>
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="outline" loading={busy === inv.id} onClick={() => void resend(inv)}>
                <Send aria-hidden />
                {t('admin.admins.resend')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setWithdraw(inv)}>
                {t('admin.admins.withdraw')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <ReasonDialog
        open={withdraw !== null}
        onOpenChange={(o) => !o && setWithdraw(null)}
        title={t('admin.admins.withdrawTitle', { email: withdraw?.email ?? '' })}
        confirmLabel={t('admin.admins.withdraw')}
        danger
        onConfirm={revoke}
        errors={INVITE_ERRORS}
      />
    </Section>
  );
}

// ---- SA03 settings ----------------------------------------------------------------------------------

/** `/admin/settings` (SA03, super): platform limits and switches; each change is versioned and audited. */
export function SettingsPage() {
  const t = useT();
  const list = useSettings();
  const rows = useMemo(() => list.data ?? [], [list.data]);
  const groups = useMemo(() => {
    const map = new Map<string, AppSetting[]>();
    for (const s of rows) map.set(s.key.split('.')[0]!, [...(map.get(s.key.split('.')[0]!) ?? []), s]);
    return [...map];
  }, [rows]);

  return (
    <Need perm="admin.settings.write">
      <div className="flex max-w-4xl flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.settings')} description={t('admin.settings.intro')} />
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.common.noResults')}>
          {groups.map(([group, items]) => (
            <Section key={group} title={t(`admin.settings.groups.${group}` as 'admin.settings.groups.checkout')}>
              <ul className="divide-y divide-border-subtle">
                {items.map((s) => (
                  <SettingRow key={s.key} setting={s} />
                ))}
              </ul>
            </Section>
          ))}
        </ListState>
      </div>
    </Need>
  );
}

function SettingRow({ setting: s }: { setting: AppSetting }) {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const money = s.unit === 'øre';
  const toInput = (v: number) => (money ? String(v / 100) : String(v));
  const [value, setValue] = useState(toInput(s.value));
  const [pending, setPending] = useState<{ value: number | null } | null>(null);
  // A saved value (here or by someone else) replaces what is in the box.
  const [seen, setSeen] = useState(s.value);
  if (seen !== s.value) {
    setSeen(s.value);
    setValue(toInput(s.value));
  }

  function propose(reset = false) {
    if (reset) return setPending({ value: null });
    const n = s.unit === 'on/off' ? Number(value) : money ? Math.round(Number(value.replace(',', '.')) * 100) : Number(value);
    if (!Number.isInteger(n)) return toast.error({ title: t('admin.settings.notNumber') });
    if (n < s.min || n > s.max) return toast.error({ title: t('admin.settings.range', { min: toInput(s.min), max: toInput(s.max) }) });
    if (n === s.value) return;
    setPending({ value: n });
  }

  async function save(reason: string) {
    if (!pending) return;
    try {
      const { data } = await api.PUT('/api/v1/admin/settings/{key}', {
        params: { path: { key: s.key } },
        body: { value: pending.value, version: s.version, reason },
      });
      queryClient.setQueryData<AppSetting[]>(adminKeys.settings, (old) => old?.map((x) => (x.key === s.key ? data! : x)));
      toast.success({ title: t('admin.settings.saved') });
    } catch (e) {
      void queryClient.invalidateQueries({ queryKey: adminKeys.settings });
      throw e;
    }
  }

  const shown = (v: number) =>
    s.unit === 'on/off' ? (v ? t('admin.settings.on') : t('admin.settings.off')) : money ? formatMoney(v, locale) : `${v} ${s.unit}`;

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-caption text-ink-600">{s.key}</p>
          <p className="text-body text-ink-900">{s.description}</p>
          <p className="text-caption text-ink-600">
            {t('admin.settings.default', { value: shown(s.default) })}
            {s.overridden && s.updatedAt ? ` · ${t('admin.settings.changed', { date: formatDateTime(s.updatedAt, locale) })}` : ''}
          </p>
        </div>
        {s.overridden ? <Badge tone="warning">{t('admin.settings.overridden')}</Badge> : null}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {s.unit === 'on/off' ? (
          <NativeSelect aria-label={s.key} value={value} onChange={(e) => setValue(e.target.value)}>
            <option value="0">{t('admin.settings.off')}</option>
            <option value="1">{t('admin.settings.on')}</option>
          </NativeSelect>
        ) : (
          <label className="flex items-center gap-2">
            <span className="sr-only">{s.key}</span>
            <Input className="w-40" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
            <span className="text-caption text-ink-600">{money ? 'kr.' : s.unit}</span>
          </label>
        )}
        <Button variant="outline" onClick={() => propose()}>
          {t('common.save')}
        </Button>
        {s.overridden ? (
          <Button variant="ghost" onClick={() => propose(true)}>
            <RotateCcw aria-hidden />
            {t('admin.settings.reset')}
          </Button>
        ) : null}
      </div>
      <ReasonDialog
        open={pending !== null}
        onOpenChange={(o) => !o && (setPending(null), setValue(toInput(s.value)))}
        title={t('admin.settings.confirmTitle', { key: s.key })}
        body={t('admin.settings.confirmBody', { from: shown(s.value), to: pending?.value === null ? shown(s.default) : shown(pending?.value ?? 0) })}
        confirmLabel={t('common.save')}
        onConfirm={save}
        errors={{ SETTINGS_VERSION_CONFLICT: 'admin.errors.VERSION_CONFLICT' }}
      />
    </li>
  );
}

// ---- SA04 notification templates -------------------------------------------------------------------

/** `/admin/templates` (SA04, super): e-mail/SMS/push texts per language; override, preview, test, reset. */
export function TemplatesPage() {
  const t = useT();
  const list = useTemplates();
  const rows = list.data ?? [];
  const [sel, setSel] = useState<{ key: string; channel: Channel; locale: 'da' | 'en' } | null>(null);

  return (
    <Need perm="admin.settings.write">
      <div className="flex flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.templates')} description={t('admin.templates.intro')} />
        <div className="rounded-lg border border-border-subtle bg-surface p-4">
          <PushToggle description="push.adminBody" />
        </div>
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.common.noResults')}>
          <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
            <ul className="flex flex-col divide-y divide-border-subtle overflow-hidden rounded-lg border border-border-subtle bg-surface shadow-e1">
              {rows.map((tpl) => (
                <li key={tpl.key} className="flex flex-col gap-2 p-4">
                  <p className="font-mono text-caption text-ink-900">{tpl.key}</p>
                  <p className="text-caption text-ink-600">{tpl.description}</p>
                  <div className="flex flex-wrap gap-1">
                    {tpl.channels.map((c) => {
                      const active = sel?.key === tpl.key && sel.channel === c.channel && sel.locale === c.locale;
                      return (
                        <button
                          key={`${c.channel}-${c.locale}`}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSel({ key: tpl.key, channel: c.channel, locale: c.locale })}
                          className={cn(
                            'rounded-full border px-2.5 py-1 text-caption font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
                            active ? 'border-ink-900 bg-ink-900 text-white' : 'border-border-strong text-ink-800 hover:bg-surface-sunken',
                          )}
                        >
                          {t(`admin.templates.channel.${c.channel}`)} · {c.locale.toUpperCase()}
                          {c.overridden ? ' •' : ''}
                        </button>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
            {sel ? (
              <TemplateEditor key={`${sel.key}/${sel.channel}/${sel.locale}`} tplKey={sel.key} channel={sel.channel} locale={sel.locale} />
            ) : (
              <p className={cn(card, 'text-body text-ink-700')}>{t('admin.templates.pick')}</p>
            )}
          </div>
        </ListState>
      </div>
    </Need>
  );
}

function TemplateEditor({ tplKey, channel, locale }: { tplKey: string; channel: Channel; locale: 'da' | 'en' }) {
  const t = useT();
  const queryClient = useQueryClient();
  const tpl = useTemplate(tplKey, channel, locale);
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [active, setActive] = useState<boolean | null>(null);
  const [preview, setPreview] = useState<{
    subject: string | null;
    body: string;
    html: string | null;
    sms: { chars: number; unicode: boolean } | null;
    errors: string[];
    warnings: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const path = { path: { key: tplKey, channel, locale } };

  if (tpl.isPending) return <Skeleton className="h-96 rounded-lg" />;
  if (tpl.isError) return <ErrorState error={tpl.error} onRetry={() => void tpl.refetch()} className={card} />;

  const d = tpl.data;
  const hasSubject = d.default.subject !== undefined;
  const curSubject = subject ?? d.override?.subject ?? d.default.subject ?? '';
  const curBody = body ?? d.override?.body ?? d.default.body;
  const curActive = active ?? d.override?.active ?? true;

  async function run(what: string, fn: () => Promise<void>) {
    setBusy(what);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(adminErrorMessage(t, e));
    } finally {
      setBusy(null);
    }
  }

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: adminKeys.template(tplKey, channel, locale) });
    void queryClient.invalidateQueries({ queryKey: adminKeys.templates });
  };

  return (
    <section className={cn(card, 'flex flex-col gap-4')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h3 font-bold text-ink-900">
          <span className="font-mono">{tplKey}</span> · {t(`admin.templates.channel.${channel}`)} · {locale.toUpperCase()}
        </h2>
        {d.override ? (
          <Badge tone="warning">{t('admin.templates.overridden', { version: d.override.version })}</Badge>
        ) : (
          <Badge tone="neutral">{t('admin.templates.builtIn')}</Badge>
        )}
      </div>
      <p className="text-caption text-ink-700">
        {t('admin.templates.variables')}: {d.variables.map((v) => `{{${v}}}`).join(', ') || '—'}
      </p>
      {hasSubject ? (
        <Field label={t('admin.templates.subject')}>
          <Input value={curSubject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
      ) : null}
      <Field label={t('admin.templates.body')}>
        <Textarea rows={channel === 'email' ? 12 : 4} value={curBody} onChange={(e) => setBody(e.target.value)} className="font-mono text-caption" />
      </Field>
      <Switch label={t('admin.templates.active')} description={t('admin.templates.activeHint')} checked={curActive} onCheckedChange={setActive} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          loading={busy === 'preview'}
          onClick={() =>
            void run('preview', async () => {
              const { data } = await api.POST('/api/v1/admin/notification-templates/{key}/{channel}/{locale}/preview', {
                params: path,
                body: { ...(hasSubject ? { subject: curSubject } : {}), body: curBody },
              });
              setPreview(data!);
            })
          }
        >
          {t('admin.templates.preview')}
        </Button>
        <Button
          loading={busy === 'save'}
          onClick={() =>
            void run('save', async () => {
              const { data } = await api.PUT('/api/v1/admin/notification-templates/{key}/{channel}/{locale}', {
                params: path,
                body: { ...(hasSubject ? { subject: curSubject } : {}), body: curBody, active: curActive },
              });
              toast.success({ title: t('admin.templates.saved') });
              if (data?.warnings.length) toast.info({ title: data.warnings.join(' ') });
              setSubject(null);
              setBody(null);
              setActive(null);
              refresh();
            })
          }
        >
          {t('common.save')}
        </Button>
        <Button
          variant="outline"
          loading={busy === 'test'}
          onClick={() =>
            void run('test', async () => {
              const { data } = await api.POST('/api/v1/admin/notification-templates/{key}/{channel}/{locale}/test', { params: path });
              if (data!.status === 'failed' || data!.status === 'skipped') toast.error({ title: t('admin.templates.testSent', { status: data!.status }) });
              else toast.success({ title: t('admin.templates.testSent', { status: data!.status }) });
            })
          }
        >
          <Send aria-hidden />
          {t('admin.templates.test')}
        </Button>
        {d.override ? (
          <Button
            variant="ghost"
            loading={busy === 'reset'}
            onClick={() =>
              window.confirm(t('admin.templates.resetConfirm')) &&
              void run('reset', async () => {
                await api.DELETE('/api/v1/admin/notification-templates/{key}/{channel}/{locale}', { params: path });
                toast.success({ title: t('admin.templates.resetDone') });
                setSubject(null);
                setBody(null);
                setActive(null);
                refresh();
              })
            }
          >
            <RotateCcw aria-hidden />
            {t('admin.templates.reset')}
          </Button>
        ) : null}
      </div>
      <FormError message={error} />
      {preview ? (
        <div className="flex flex-col gap-3 border-t border-border-subtle pt-4">
          <h3 className="font-semibold text-ink-900">{t('admin.templates.previewTitle')}</h3>
          {preview.errors.length ? <Alert tone="danger">{preview.errors.join(' ')}</Alert> : null}
          {preview.warnings.length ? <Alert tone="warning">{preview.warnings.join(' ')}</Alert> : null}
          {preview.subject ? <p className="font-semibold text-ink-900">{preview.subject}</p> : null}
          {preview.html ? (
            <iframe
              title={t('admin.templates.previewTitle')}
              sandbox=""
              srcDoc={preview.html}
              className="h-96 w-full rounded-md border border-border-subtle bg-white"
            />
          ) : (
            <p className="rounded-md bg-surface-sunken p-3 text-body whitespace-pre-wrap text-ink-900">{preview.body}</p>
          )}
          {preview.sms ? (
            <p className="text-caption text-ink-600">
              {t('admin.templates.sms', { chars: preview.sms.chars, unicode: preview.sms.unicode ? 'Unicode' : 'GSM-7' })}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

// ---- SA05 audit log ----------------------------------------------------------------------------------

/** `/admin/audit` (SA05): who did what, newest first; filter by action, entity, actor, period. */
export function AuditPage() {
  const t = useT();
  const locale = useLocale();
  const [draft, setDraft] = useState<AuditFilter>({});
  const [filter, setFilter] = useState<AuditFilter>({});
  const log = useAuditLog(filter);
  const rows = useMemo(() => log.data?.pages.flatMap((p) => p.items) ?? [], [log.data]);
  const [open, setOpen] = useState<string | null>(null);
  const set = (k: keyof AuditFilter) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [k]: e.target.value || undefined });

  function apply(e: React.FormEvent) {
    e.preventDefault();
    setFilter({
      ...draft,
      from: draft.from ? new Date(draft.from).toISOString() : undefined,
      to: draft.to ? new Date(`${draft.to}T23:59:59`).toISOString() : undefined,
    });
  }

  return (
    <Need perm="admin.audit.read">
      <div className="flex flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.audit')} description={t('admin.audit.intro')} />
        <form onSubmit={apply} className={cn(card, 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3')}>
          <Field label={t('admin.audit.action')}>
            <Input value={draft.action ?? ''} onChange={set('action')} placeholder="admin.customer_blocked" />
          </Field>
          <Field label={t('admin.audit.entity')}>
            <Input value={draft.entity ?? ''} onChange={set('entity')} placeholder="restaurant_order" />
          </Field>
          <Field label={t('admin.audit.entityId')}>
            <Input value={draft.entityId ?? ''} onChange={set('entityId')} />
          </Field>
          <Field label={t('admin.audit.actor')}>
            <Input value={draft.actor ?? ''} onChange={set('actor')} placeholder="uuid" />
          </Field>
          <Field label={t('admin.audit.from')}>
            <Input type="date" value={draft.from ?? ''} onChange={set('from')} />
          </Field>
          <Field label={t('admin.audit.to')}>
            <Input type="date" value={draft.to ?? ''} onChange={set('to')} />
          </Field>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
            <Button type="submit">{t('admin.audit.apply')}</Button>
            <Button type="button" variant="ghost" onClick={() => (setDraft({}), setFilter({}))}>
              {t('admin.audit.clear')}
            </Button>
          </div>
        </form>
        <ListState query={log} empty={rows.length === 0} emptyTitle={t('admin.audit.empty')}>
          <DataTable
            caption={t('nav.admin.audit')}
            columns={[t('admin.col.time'), t('admin.audit.actor'), t('admin.audit.action'), t('admin.audit.entity'), t('admin.common.reason'), '']}
          >
            {rows.map((a) => (
              <Fragment key={a.id}>
                <tr>
                  <td className={`${td} tnum whitespace-nowrap`}>{formatDateTime(a.createdAt, locale)}</td>
                  <td className={td}>
                    {a.actor.name ?? shortId(a.actor.userId)}
                    <span className="block text-caption text-ink-600">{a.actor.role}</span>
                  </td>
                  <th scope="row" className={`${td} font-mono text-caption font-normal`}>
                    {a.action}
                  </th>
                  <td className={`${td} text-caption`}>
                    {a.entity}
                    <span className="block font-mono text-ink-600">{shortId(a.entityId)}</span>
                  </td>
                  <td className={`${td} max-w-xs`}>{a.reason ?? '—'}</td>
                  <td className={`${td} text-right`}>
                    <Button size="sm" variant="ghost" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}>
                      {open === a.id ? t('admin.audit.less') : t('admin.audit.more')}
                    </Button>
                  </td>
                </tr>
                {open === a.id ? (
                  <tr>
                    <td colSpan={6} className="bg-surface-sunken px-4 py-3">
                      <pre className="max-h-80 overflow-auto text-caption whitespace-pre-wrap text-ink-800">
                        {JSON.stringify(
                          { before: a.before, after: a.after, metadata: a.metadata, ip: a.ip, requestId: a.requestId, entityId: a.entityId },
                          null,
                          2,
                        )}
                      </pre>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </DataTable>
          <LoadMore hasNext={!!log.hasNextPage} loading={log.isFetchingNextPage} onMore={() => void log.fetchNextPage()} />
        </ListState>
      </div>
    </Need>
  );
}

// ---- SA06 DAC7 export ---------------------------------------------------------------------------------

const DAC7_FIRST_YEAR = 2025;

/** `/admin/exports/dac7` (SA06, super): the yearly seller file; needs a fresh authenticator code. */
export function Dac7Page() {
  const t = useT();
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear - DAC7_FIRST_YEAR + 1 }, (_, i) => thisYear - i);
  const [year, setYear] = useState(String(Math.max(DAC7_FIRST_YEAR, thisYear - 1)));
  const [code, setCode] = useState('');
  const [override, setOverride] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = Number(year) === thisYear;

  async function download() {
    setError(null);
    if (!/^\d{6}$/.test(code)) return setError(t('admin.dac7.codeInvalid'));
    if (current && (!override || reason.trim().length < 20)) return setError(t('admin.dac7.overrideNeeded'));
    setBusy(true);
    try {
      const qs = new URLSearchParams({ year, ...(current ? { override: 'true', reason: reason.trim() } : {}) });
      // Plain fetch: a 401 here means "wrong code", not an expired session, so no refresh-and-retry.
      const res = await fetch(`${API_URL}/api/v1/admin/exports/dac7?${qs}`, { credentials: 'include', headers: { 'x-totp-code': code } });
      if (!res.ok) throw await toApiError(res);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement('a'), { href: url, download: `dac7-${year}.csv` });
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success({ title: t('admin.dac7.done') });
      setCode('');
    } catch (e) {
      setError(adminErrorMessage(t, e, { DAC7_PERIOD_INCOMPLETE: 'admin.dac7.incomplete' }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Need perm="admin.export.dac7">
      <div className="flex max-w-2xl flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.dac7')} description={t('admin.dac7.intro')} />
        <Alert tone="warning" title={t('admin.dac7.sensitiveTitle')}>
          {t('admin.dac7.sensitive')}
        </Alert>
        <div className={cn(card, 'flex flex-col gap-4')}>
          <Field label={t('admin.dac7.year')}>
            <NativeSelect value={year} onChange={(e) => setYear(e.target.value)}>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {current ? (
            <>
              <Alert tone="info">{t('admin.dac7.currentYear')}</Alert>
              <Checkbox label={t('admin.dac7.override')} checked={override} onCheckedChange={(v) => setOverride(v === true)} />
              {override ? (
                <Field label={t('admin.common.reason')} hint={t('admin.common.reasonHint', { min: 20 })} required>
                  <Textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                </Field>
              ) : null}
            </>
          ) : null}
          <Field label={t('admin.dac7.code')} hint={t('admin.dac7.codeHint')} required>
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              className="tnum w-40"
            />
          </Field>
          <Button className="self-start" loading={busy} onClick={() => void download()}>
            <Download aria-hidden />
            {t('admin.dac7.download')}
          </Button>
          <FormError message={error} />
        </div>
      </div>
    </Need>
  );
}

// ---- SA07 system health & outbox --------------------------------------------------------------------

const OUTBOX_TABS = ['dead', 'pending', 'published'] as const;

/** `/admin/system` (SA07, super): the event outbox; replay a dead event with a reason. */
function PushHealth() {
  const t = useT();
  const q = useQuery({
    queryKey: ['admin', 'push-metrics'],
    queryFn: async () => (await api.GET('/api/v1/admin/metrics/push')).data!,
    refetchInterval: 60000,
    retry: 1,
  });
  if (q.isPending) return <Skeleton className="h-16 w-full" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const m = q.data;
  return (
    <section className="rounded-lg border border-border-subtle bg-surface p-4">
      <h2 className="text-h4 font-semibold">{t('push.health')}</h2>
      <p className="my-2 text-body">{t('push.browsers', { registered: m.registered, used: m.used })}</p>
      {!m.configured ? <Alert tone="warning">{t('push.unavailable')}</Alert> : null}
      <p className="text-caption text-ink-700">{t('push.window')}</p>
      <dl className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(['sent', 'queued', 'skipped', 'failed'] as const).map((k) => (
          <div key={k} className="rounded-md bg-surface-sunken p-3">
            <dt className="text-caption text-ink-700">{t(`push.stats.${k}`)}</dt>
            <dd className="tnum text-h3 font-semibold">{k === 'sent' ? m.sent + m.delivered : m[k]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
function WorkerHealth() {
  const t = useT(),
    locale = useLocale();
  const state = useQuery({
    queryKey: ['admin', 'worker-health'],
    queryFn: async () => (await api.GET('/api/v1/admin/metrics/worker')).data!,
    refetchInterval: 30000,
    retry: 1,
  });
  if (state.isPending) return <Skeleton className="h-16 w-full" />;
  if (state.isError) return <ErrorState error={state.error} onRetry={() => void state.refetch()} />;
  const m = state.data.metrics;
  if (!state.data.online || !m) return <Alert tone="danger">{t('common.workerOffline')}</Alert>;
  const warn = m.failed > 0 || m.waitingMs > 120000 || m.overduePayments > 0;
  return (
    <Alert tone={warn ? 'warning' : 'success'} title={t(warn ? 'common.workerAttention' : 'common.workerOnline')}>
      {t('common.workerStats', {
        time: formatDateTime(m.at, locale),
        queued: m.waiting,
        seconds: Math.round(m.waitingMs / 1000),
        failed: m.failed,
        overdue: m.overduePayments,
      })}
    </Alert>
  );
}
export function SystemPage() {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<(typeof OUTBOX_TABS)[number]>('dead');
  const list = useOutbox(status);
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const [replay, setReplay] = useState<OutboxEvent | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  async function run(reason: string) {
    if (!replay) return;
    await api.POST('/api/v1/admin/outbox/{id}/replay', { params: { path: { id: replay.id } }, body: { reason } });
    toast.success({ title: t('admin.system.replayed') });
    void queryClient.invalidateQueries({ queryKey: adminKeys.outbox });
    void queryClient.invalidateQueries({ queryKey: adminKeys.metrics });
  }

  return (
    <Need perm="admin.outbox.replay">
      <div className="flex flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.system')} description={t('admin.system.intro')} />
        <WorkerHealth />
        <PushHealth />
        <FilterTabs value={status} options={OUTBOX_TABS} onChange={setStatus} label={t('admin.common.status')} render={(s) => t(`status.outbox.${s}`)} />
        <ListState query={list} empty={rows.length === 0} emptyTitle={t(status === 'dead' ? 'admin.system.noDead' : 'admin.common.noResults')}>
          <DataTable
            caption={t('nav.admin.system')}
            columns={['#', t('admin.system.event'), t('admin.system.aggregate'), t('admin.system.attempts'), t('admin.col.time'), t('admin.col.status'), '']}
            numeric={[3]}
          >
            {rows.map((e) => (
              <Fragment key={e.id}>
                <tr>
                  <td className={`${td} tnum`}>{e.id}</td>
                  <th scope="row" className={`${td} font-mono text-caption font-normal`}>
                    {e.eventType}
                  </th>
                  <td className={`${td} text-caption`}>
                    {e.aggregate} <span className="font-mono text-ink-600">{shortId(e.aggregateId)}</span>
                  </td>
                  <td className={`${td} tnum text-right`}>{e.attempts}</td>
                  <td className={`${td} tnum whitespace-nowrap`}>{formatDateTime(e.deadAt ?? e.publishedAt ?? e.createdAt, locale)}</td>
                  <td className={td}>
                    <StatusChip domain="outbox" value={e.status} size="sm" />
                  </td>
                  <td className={`${td} text-right whitespace-nowrap`}>
                    <Button size="sm" variant="ghost" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}>
                      {open === e.id ? t('admin.audit.less') : t('admin.audit.more')}
                    </Button>
                    {e.status === 'dead' ? (
                      <Button size="sm" variant="outline" onClick={() => setReplay(e)}>
                        {t('admin.system.replay')}
                      </Button>
                    ) : null}
                  </td>
                </tr>
                {open === e.id ? (
                  <tr>
                    <td colSpan={7} className="bg-surface-sunken px-4 py-3">
                      {e.lastError ? <p className="mb-2 text-caption text-danger-ink">{e.lastError}</p> : null}
                      <pre className="max-h-80 overflow-auto text-caption whitespace-pre-wrap text-ink-800">{JSON.stringify(e.payload, null, 2)}</pre>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </DataTable>
          <LoadMore hasNext={!!list.hasNextPage} loading={list.isFetchingNextPage} onMore={() => void list.fetchNextPage()} />
        </ListState>
        <ReasonDialog
          open={replay !== null}
          onOpenChange={(o) => !o && setReplay(null)}
          title={t('admin.system.replayTitle', { id: replay?.id ?? 0 })}
          body={t('admin.system.replayBody')}
          confirmLabel={t('admin.system.replay')}
          onConfirm={run}
        />
      </div>
    </Need>
  );
}

// ---- SA08 payments / SA09 statements -------------------------------------------------------------

const SESSION_TABS = ['', 'open', 'completed', 'expired', 'failed'] as const;
const ACCOUNT_TABS = ['', 'pending', 'enabled', 'restricted', 'disabled'] as const;

/** `/admin/payments` (SA08): hosted payment sessions and restaurants' payment accounts. */
export function PaymentsMonitorPage() {
  const t = useT();
  const href = useHref();
  const [view, setView] = useState<'sessions' | 'accounts'>('sessions');
  return (
    <Need perm="admin.payment.read">
      <div className="flex flex-col gap-6">
        <PageHeader
          className="mb-0"
          title={t('nav.admin.payments')}
          description={t('admin.payments.intro')}
          actions={
            <Button asChild variant="outline">
              <Link href={href('/admin/orders')}>{t('admin.payments.toOrders')}</Link>
            </Button>
          }
        />
        <FilterTabs
          value={view}
          options={['sessions', 'accounts'] as const}
          onChange={setView}
          label={t('nav.admin.payments')}
          render={(v) => t(`admin.payments.${v}`)}
        />
        {view === 'sessions' ? <PaymentSessions /> : <PaymentAccounts />}
      </div>
    </Need>
  );
}

function PaymentSessions() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [status, setStatus] = useState<(typeof SESSION_TABS)[number]>('');
  const [page, setPage] = useState(1);
  const list = usePaymentSessions(status, page);
  const rows = list.data?.items ?? [];
  const last24h = list.data?.last24h ?? {};
  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="last24h" className={cn(card, 'flex flex-wrap items-center gap-x-6 gap-y-2')}>
        <h2 id="last24h" className="text-body font-semibold text-ink-900">
          {t('admin.payments.last24h')}
        </h2>
        {(['completed', 'open', 'expired', 'failed'] as const).map((k) => (
          <span key={k} className="flex items-center gap-2">
            <StatusChip domain="paymentSession" value={k} size="sm" />
            <span className="tnum font-semibold text-ink-900">{last24h[k] ?? 0}</span>
          </span>
        ))}
      </section>
      <FilterTabs
        value={status}
        options={SESSION_TABS}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        label={t('admin.common.status')}
        render={(v) => (v ? t(`status.paymentSession.${v}`) : t('admin.common.all'))}
      />
      <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.payments.noSessions')}>
        <DataTable
          caption={t('admin.payments.sessions')}
          columns={[t('admin.col.time'), t('admin.payments.orders'), t('admin.payments.method'), t('admin.payments.amount'), t('admin.col.status'), '']}
          numeric={[3]}
        >
          {rows.map((p) => (
            <tr key={p.id}>
              <td className={`${td} tnum whitespace-nowrap`}>{formatDateTime(p.createdAt, locale)}</td>
              <th scope="row" className={`${td} font-normal`}>
                <span className="tnum font-semibold text-ink-900">{p.orderNumbers || '—'}</span>
                <span className="block text-caption text-ink-600">{p.restaurants}</span>
              </th>
              <td className={td}>{t(`admin.payments.methods.${p.method}` as never)}</td>
              <td className={`${td} tnum text-right`}>{formatMoney(p.totalOre, locale)}</td>
              <td className={td}>
                <StatusChip domain="paymentSession" value={p.status} size="sm" />
              </td>
              <td className={`${td} text-right`}>
                <Button asChild size="sm" variant="ghost">
                  <Link href={href(`/admin/orders/${p.checkoutId}`)}>{t('admin.payments.open')}</Link>
                </Button>
              </td>
            </tr>
          ))}
        </DataTable>
        <Pager page={page} count={rows.length} onPage={setPage} />
      </ListState>
    </div>
  );
}

function PaymentAccounts() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [status, setStatus] = useState<(typeof ACCOUNT_TABS)[number]>('');
  const [page, setPage] = useState(1);
  const list = usePaymentAccounts(status, page);
  const rows = list.data?.items ?? [];
  return (
    <div className="flex flex-col gap-4">
      <FilterTabs
        value={status}
        options={ACCOUNT_TABS}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        label={t('admin.common.status')}
        render={(v) => (v ? t(`status.paymentAccount.${v}`) : t('admin.common.all'))}
      />
      <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.payments.noAccounts')}>
        <DataTable
          caption={t('admin.payments.accounts')}
          columns={[
            t('admin.terminals.restaurant'),
            t('admin.payments.provider'),
            t('admin.col.status'),
            t('admin.payments.charges'),
            t('admin.payments.payouts'),
            t('admin.payments.changed'),
          ]}
        >
          {rows.map((a) => (
            <tr key={a.id}>
              <th scope="row" className={`${td} font-normal`}>
                <Link href={href(`/admin/restaurants/${a.restaurant.id}`)} className="font-semibold text-brand-800 underline-offset-4 hover:underline">
                  {a.restaurant.name}
                </Link>
                <span className="block text-caption text-ink-600">{a.merchant.legalName}</span>
              </th>
              <td className={td}>
                {a.provider} <span className="font-mono text-caption text-ink-600">{a.accountId}</span>
              </td>
              <td className={td}>
                <StatusChip domain="paymentAccount" value={a.status} size="sm" />
              </td>
              <td className={td}>{a.chargesEnabled ? t('common.yes') : t('common.no')}</td>
              <td className={td}>{a.payoutsEnabled ? t('common.yes') : t('common.no')}</td>
              <td className={`${td} tnum whitespace-nowrap`}>{formatDateTime(a.updatedAt, locale)}</td>
            </tr>
          ))}
        </DataTable>
        <Pager page={page} count={rows.length} onPage={setPage} />
      </ListState>
    </div>
  );
}

/** The previous calendar month as YYYY-MM (statements exist for closed months only). */
function lastMonth(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** `/admin/fees` (SA09, super): 0 % commission, and every restaurant's monthly statement. */
export function FeesPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const [period, setPeriod] = useState(lastMonth);
  const [page, setPage] = useState(1);
  const list = useStatements(period, page);
  const rows = list.data?.items ?? [];
  const totals = list.data?.totals;
  return (
    <Need perm="admin.statement.read">
      <div className="flex flex-col gap-6">
        <PageHeader className="mb-0" title={t('nav.admin.fees')} description={t('admin.fees.intro')} />
        <Section title={t('admin.fees.zeroTitle')}>
          <p className="text-body text-ink-800">{t('admin.fees.zero')}</p>
        </Section>
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t('admin.fees.month')} className="w-48">
            <Input
              type="month"
              value={period}
              max={lastMonth()}
              onChange={(e) => {
                setPeriod(e.target.value);
                setPage(1);
              }}
            />
          </Field>
          {totals ? (
            <dl className="flex flex-wrap gap-x-6 gap-y-2 text-body">
              {(
                [
                  ['admin.fees.gross', formatMoney(totals.grossOre, locale)],
                  ['admin.fees.refunds', formatMoney(totals.refundsOre, locale)],
                  ['admin.fees.commission', formatMoney(totals.commissionOre, locale)],
                  ['admin.fees.net', formatMoney(totals.netOre, locale)],
                  ['admin.fees.completed', String(totals.completedOrders)],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-caption text-ink-600">{t(k)}</dt>
                  <dd className="tnum font-semibold text-ink-900">{v}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        <ListState query={list} empty={rows.length === 0} emptyTitle={t('admin.fees.none')} emptyBody={t('admin.fees.noneBody')}>
          <DataTable
            caption={t('admin.fees.statements')}
            columns={[
              t('admin.terminals.restaurant'),
              t('admin.fees.orders'),
              t('admin.fees.gross'),
              t('admin.fees.refunds'),
              t('admin.fees.commission'),
              t('admin.fees.net'),
            ]}
            numeric={[1, 2, 3, 4, 5]}
          >
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" className={`${td} font-normal`}>
                  <Link href={href(`/admin/restaurants/${r.restaurant.id}`)} className="font-semibold text-brand-800 underline-offset-4 hover:underline">
                    {r.restaurant.name}
                  </Link>
                  <span className="block text-caption text-ink-600">
                    {r.merchant.legalName} · CVR {r.merchant.cvr}
                  </span>
                </th>
                <td className={`${td} tnum text-right`}>{r.completedOrders}</td>
                <td className={`${td} tnum text-right`}>{formatMoney(r.grossOre, locale)}</td>
                <td className={`${td} tnum text-right`}>{formatMoney(r.refundsOre, locale)}</td>
                <td className={`${td} tnum text-right`}>{formatMoney(r.commissionOre, locale)}</td>
                <td className={`${td} tnum text-right font-semibold`}>{formatMoney(r.netOre, locale)}</td>
              </tr>
            ))}
          </DataTable>
          <Pager page={page} count={rows.length} onPage={setPage} />
        </ListState>
      </div>
    </Need>
  );
}
