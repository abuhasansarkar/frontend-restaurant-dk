'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Lock, Monitor, RotateCw, Search, Send, UserPlus, Users, X } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, Input, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { formatDate, formatPhone, formatRelative, maskPhone } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import {
  INVITE_TTL_HOURS,
  STAFF_ROLES,
  memberName,
  useMerchantMe,
  useStaff,
  useStaffActions,
  type RoleGrant,
  type StaffInvite,
  type StaffMember,
} from '@/lib/merchant/staff';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';

export const STAFF_ERRORS: Partial<Record<string, MessageKey>> = {
  ALREADY_STAFF: 'merchant.staff.errors.ALREADY_STAFF',
  MEMBER_OF_OTHER_MERCHANT: 'merchant.staff.errors.MEMBER_OF_OTHER_MERCHANT',
  INVITE_NOT_PENDING: 'merchant.staff.errors.INVITE_NOT_PENDING',
  OWNER_PROTECTED: 'merchant.staff.errors.OWNER_PROTECTED',
  MANAGER_PROTECTED: 'merchant.staff.errors.MANAGER_PROTECTED',
  LAST_OWNER: 'merchant.staff.errors.LAST_OWNER',
  CANNOT_CHANGE_SELF: 'merchant.staff.errors.CANNOT_CHANGE_SELF',
  DEVICE_ROLES_FIXED: 'merchant.staff.errors.DEVICE_ROLES_FIXED',
  RESTAURANT_NOT_IN_MERCHANT: 'merchant.staff.errors.RESTAURANT_NOT_IN_MERCHANT',
  RATE_LIMITED: 'merchant.staff.errors.RATE_LIMITED',
  VALIDATION_ERROR: 'merchant.staff.errors.VALIDATION_ERROR',
};

const card = 'rounded-lg border border-border-subtle bg-surface shadow-e1';

/** Restaurants the viewer may hand out roles in, and whether they may grant "manager". */
function useGrantScope() {
  const me = useMerchantMe();
  return useMemo(() => {
    const data = me.data;
    if (!data) return { restaurants: [], canGrantManager: false };
    const restaurants = data.restaurants.filter((r) => data.isOwner || r.permissions.includes('staff.write')).map((r) => ({ id: r.id, name: r.name }));
    return { restaurants, canGrantManager: data.isOwner };
  }, [me.data]);
}

/** `/merchant/[rid]/staff` (M13). */
export function StaffPage() {
  const t = useT();
  const href = useHref();
  const { rid, restaurantName, can } = useMerchant();
  const staff = useStaff(rid);
  const writable = can('staff.write');
  const [query, setQuery] = useState('');
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);

  const members = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = staff.data?.members ?? [];
    if (!q) return list;
    return list.filter((m) => [memberName(m), m.email, m.phone].some((v) => v?.toLowerCase().includes(q)));
  }, [staff.data, query]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={t('merchant.staff.title')}
        description={
          <>
            <span className="font-semibold text-ink-900">{restaurantName}</span> · {t('merchant.staff.intro')}
          </>
        }
        actions={
          writable ? (
            <Button onClick={() => setInviting(true)}>
              <UserPlus aria-hidden className="size-4" />
              {t('merchant.staff.invite')}
            </Button>
          ) : null
        }
      />
      {staff.isPending ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : staff.isError ? (
        <ErrorState error={staff.error} onRetry={() => void staff.refetch()} variant="page" />
      ) : (
        <Tabs defaultValue="members" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="members">{t('merchant.staff.membersTab', { count: staff.data.members.length })}</TabsTrigger>
              <TabsTrigger value="invites">{t('merchant.staff.invitesTab', { count: staff.data.invites.length })}</TabsTrigger>
            </TabsList>
            <Input
              type="search"
              className="w-full sm:w-72"
              leading={<Search />}
              aria-label={t('merchant.staff.search')}
              placeholder={t('merchant.staff.search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <TabsContent value="members" className="flex flex-col gap-4">
            {staff.data.members.length <= 1 && !staff.data.invites.length ? (
              <EmptyState
                icon={<Users />}
                title={t('merchant.staff.emptyTitle')}
                body={t('merchant.staff.emptyBody')}
                action={
                  writable ? (
                    <Button onClick={() => setInviting(true)}>
                      <UserPlus aria-hidden className="size-4" />
                      {t('merchant.staff.invite')}
                    </Button>
                  ) : null
                }
                className={`${card} p-6`}
              />
            ) : null}
            <ul aria-label={t('merchant.staff.membersLabel')} className={`${card} divide-y divide-border-subtle`}>
              {members.map((m) => (
                <MemberRow key={m.membershipId} member={m} onEdit={() => setEditing(m)} />
              ))}
              {members.length === 0 ? <li className="p-5 text-body text-ink-600">{t('merchant.staff.noMatch')}</li> : null}
            </ul>
            {staff.data.devices.length ? (
              <Link
                href={href(`/merchant/${rid}/settings/devices`)}
                className={`${card} flex items-center gap-3 p-4 text-body text-ink-800 hover:border-brand-600 focus-visible:outline-2 focus-visible:outline-brand-600`}
              >
                <Monitor aria-hidden className="size-5 text-ink-600" />
                <span className="flex-1">{t('merchant.staff.devicesLink', { count: staff.data.devices.length })}</span>
                <span className="font-semibold text-brand-800">{t('merchant.staff.manageDevices')}</span>
              </Link>
            ) : null}
          </TabsContent>
          <TabsContent value="invites">
            {staff.data.invites.length ? (
              <ul aria-label={t('merchant.staff.invitesLabel')} className={`${card} divide-y divide-border-subtle`}>
                {staff.data.invites.map((i) => (
                  <InviteRow key={i.id} invite={i} />
                ))}
              </ul>
            ) : (
              <EmptyState icon={<Send />} title={t('merchant.staff.noInvites')} className={`${card} p-6`} />
            )}
          </TabsContent>
        </Tabs>
      )}

      <Sheet open={inviting} onOpenChange={setInviting}>
        {inviting ? <InviteSheet onDone={() => setInviting(false)} /> : null}
      </Sheet>
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        {editing ? <RolesSheet key={editing.membershipId} member={editing} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </div>
  );
}

function RoleChips({ owner, roles }: { owner?: boolean; roles: readonly string[] }) {
  const t = useT();
  return (
    <span className="flex flex-wrap gap-1">
      {owner ? <Badge tone="action">{t('role.owner')}</Badge> : null}
      {roles.map((r) => (
        <Badge key={r}>{t(`role.${r}` as MessageKey)}</Badge>
      ))}
    </span>
  );
}

function MemberRow({ member: m, onEdit }: { member: StaffMember; onEdit: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const actions = useStaffActions(rid);
  const writable = can('staff.write');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = memberName(m);
  const phone = m.phone ? (writable ? formatPhone(m.phone) : maskPhone(m.phone)) : null;

  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await work();
      toast.success({ title: done });
      setConfirm(false);
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error, STAFF_ERRORS) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="grid gap-3 p-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] md:items-center md:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={name} />
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink-900">{name}</p>
          <p className="truncate text-caption text-ink-600">{[m.email, phone].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <RoleChips owner={m.isOwner} roles={m.rolesHere} />
        {m.status !== 'active' ? <StatusChip domain="membership" value={m.status} size="sm" /> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 md:justify-end">
        <span className="text-caption text-ink-600">
          {m.lastLoginAt ? t('merchant.staff.lastSeen', { when: formatRelative(m.lastLoginAt, locale) }) : t('merchant.staff.neverSeen')}
        </span>
        {writable && m.manageable ? (
          m.status === 'active' ? (
            <>
              <Button size="sm" variant="outline" onClick={onEdit} aria-label={t('merchant.staff.editRolesFor', { name })}>
                {t('merchant.staff.editRoles')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-danger-ink"
                onClick={() => setConfirm(true)}
                aria-label={t('merchant.staff.deactivateFor', { name })}
              >
                {t('merchant.staff.deactivate')}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="outline"
              loading={busy}
              aria-label={t('merchant.staff.reactivateFor', { name })}
              onClick={() => void run(() => actions.reactivate(m.membershipId), t('merchant.staff.reactivated', { name }))}
            >
              {t('merchant.staff.reactivate')}
            </Button>
          )
        ) : writable && !m.manageable ? (
          <span className="inline-flex items-center gap-1 text-caption text-ink-500">
            <Lock aria-hidden className="size-3.5" />
            {t(m.isOwner || m.rolesHere.includes('manager') ? 'merchant.staff.ownerOnly' : 'merchant.staff.notYou')}
          </span>
        ) : null}
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent
          size="sm"
          title={t('merchant.staff.deactivateTitle', { name })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button
                variant="danger"
                loading={busy}
                onClick={() => void run(() => actions.deactivate(m.membershipId), t('merchant.staff.deactivated', { name }))}
              >
                {t('merchant.staff.deactivate')}
              </Button>
            </>
          }
        >
          <ul className="list-disc pl-5 text-body text-ink-800">
            <li>{t('merchant.staff.deactivateSignOut')}</li>
            {m.rolesHere.includes('driver') ? <li>{t('merchant.staff.deactivateDeliveries')}</li> : null}
            <li>{t('merchant.staff.deactivateUndo')}</li>
          </ul>
        </DialogContent>
      </Dialog>
    </li>
  );
}

function InviteRow({ invite: i }: { invite: StaffInvite }) {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const actions = useStaffActions(rid);
  const [busy, setBusy] = useState<'resend' | 'revoke' | null>(null);
  const contact = [i.firstName, i.email, i.phone ? formatPhone(i.phone) : null].filter(Boolean).join(' · ');
  const rolesHere = i.roles.filter((g) => g.restaurantId === rid).map((g) => g.role);

  async function run(kind: 'resend' | 'revoke') {
    setBusy(kind);
    try {
      if (kind === 'resend') await actions.resend(i.id);
      else await actions.revoke(i.id);
      toast.success({ title: t(kind === 'resend' ? 'merchant.staff.resent' : 'merchant.staff.revoked') });
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error, STAFF_ERRORS) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="grid gap-3 p-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] md:items-center md:px-5">
      <div className="min-w-0">
        <p className="truncate font-semibold text-ink-900">{contact}</p>
        <p className="text-caption text-ink-600">{t('merchant.staff.expires', { date: formatDate(i.expiresAt, locale) })}</p>
      </div>
      <RoleChips roles={rolesHere} />
      {can('staff.write') ? (
        <div className="flex gap-2 md:justify-end">
          <Button size="sm" variant="outline" loading={busy === 'resend'} disabled={busy !== null} onClick={() => void run('resend')}>
            <RotateCw aria-hidden className="size-4" />
            {t('merchant.staff.resend')}
          </Button>
          <Button size="sm" variant="ghost" className="text-danger-ink" loading={busy === 'revoke'} disabled={busy !== null} onClick={() => void run('revoke')}>
            <X aria-hidden className="size-4" />
            {t('merchant.staff.revoke')}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/** Role checkboxes per restaurant, each in its own fieldset. */
function RoleGrid({ value, onChange }: { value: RoleGrant[]; onChange: (next: RoleGrant[]) => void }) {
  const t = useT();
  const { restaurants, canGrantManager } = useGrantScope();
  const has = (restaurantId: string, role: string) => value.some((g) => g.restaurantId === restaurantId && g.role === role);
  const toggle = (restaurantId: string, role: RoleGrant['role'], on: boolean) =>
    onChange(on ? [...value, { restaurantId, role }] : value.filter((g) => !(g.restaurantId === restaurantId && g.role === role)));
  const roles = STAFF_ROLES.filter((r) => r !== 'manager' || canGrantManager);
  return (
    <div className="flex flex-col gap-4">
      {restaurants.map((r) => (
        <fieldset key={r.id} className="rounded-md border border-border-subtle p-3">
          <legend className="px-1 text-body font-semibold text-ink-900">{r.name}</legend>
          <div className="grid grid-cols-2 gap-2">
            {roles.map((role) => (
              <Checkbox key={role} label={t(`role.${role}`)} checked={has(r.id, role)} onCheckedChange={(on) => toggle(r.id, role, on === true)} />
            ))}
          </div>
        </fieldset>
      ))}
      {!canGrantManager ? <p className="text-caption text-ink-600">{t('merchant.staff.managerOwnerOnly')}</p> : null}
    </div>
  );
}

function InviteSheet({ onDone }: { onDone: () => void }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const actions = useStaffActions(rid);
  const [form, setForm] = useState({ email: '', phone: '', firstName: '', locale });
  const [roles, setRoles] = useState<RoleGrant[]>([{ restaurantId: rid, role: 'cashier' }]);
  const [errors, setErrors] = useState<{ contact?: string; roles?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    const next: typeof errors = {};
    const email = form.email.trim();
    const phone = form.phone.trim();
    if (!email && !phone) next.contact = t('merchant.staff.errors.contactRequired');
    else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.contact = t('merchant.staff.errors.emailInvalid');
    if (!roles.length) next.roles = t('merchant.staff.errors.rolesRequired');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setFormError(null);
    try {
      await actions.invite({
        ...(email ? { email } : {}),
        ...(phone ? { phone } : {}),
        ...(form.firstName.trim() ? { firstName: form.firstName.trim() } : {}),
        locale: form.locale,
        roles,
      });
      toast.success({ title: t('merchant.staff.invited', { contact: email || phone }) });
      onDone();
    } catch (error) {
      setFormError(merchantErrorMessage(t, error, STAFF_ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={t('merchant.staff.inviteTitle')}
      description={t('merchant.staff.expiresIn', { hours: INVITE_TTL_HOURS })}
      footer={
        <Button block loading={busy} onClick={() => void send()}>
          <Send aria-hidden className="size-4" />
          {t('merchant.staff.sendInvite')}
        </Button>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <FormError message={formError} />
        <Field label={t('merchant.staff.email')} error={errors.contact}>
          <Input type="email" autoComplete="off" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
        </Field>
        <Field label={t('merchant.staff.phone')} hint={t('merchant.staff.contactHint')}>
          <Input type="tel" autoComplete="off" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
        </Field>
        <Field label={t('merchant.staff.firstName')} optionalText={t('common.optional')}>
          <Input maxLength={80} value={form.firstName} onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))} />
        </Field>
        <Field label={t('merchant.staff.inviteLanguage')}>
          <NativeSelect value={form.locale} onChange={(e) => setForm((f) => ({ ...f, locale: e.target.value as 'da' | 'en' }))}>
            <option value="da">{t('common.danish')}</option>
            <option value="en">{t('common.english')}</option>
          </NativeSelect>
        </Field>
        <div className="flex flex-col gap-2">
          <p className="text-body font-semibold text-ink-900">{t('merchant.staff.roles')}</p>
          <RoleGrid value={roles} onChange={setRoles} />
          {errors.roles ? <p className="text-caption font-semibold text-danger-ink">{errors.roles}</p> : null}
        </div>
        <button type="submit" hidden />
      </form>
    </SheetContent>
  );
}

function RolesSheet({ member, onDone }: { member: StaffMember; onDone: () => void }) {
  const t = useT();
  const { rid } = useMerchant();
  const actions = useStaffActions(rid);
  const [roles, setRoles] = useState<RoleGrant[]>(member.roles);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = memberName(member);

  async function save() {
    if (!roles.length) {
      setError(t('merchant.staff.errors.rolesRequiredMember'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await actions.setRoles(member.membershipId, roles);
      toast.success({ title: t('merchant.staff.rolesSaved', { name }) });
      onDone();
    } catch (e) {
      setError(merchantErrorMessage(t, e, STAFF_ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={t('merchant.staff.rolesTitle', { name })}
      description={t('merchant.staff.rolesNote')}
      footer={
        <Button block loading={busy} onClick={() => void save()}>
          {t('common.save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <FormError message={error} />
        <RoleGrid value={roles} onChange={setRoles} />
      </div>
    </SheetContent>
  );
}
