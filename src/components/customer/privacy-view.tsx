'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PasswordInput } from '@/components/auth/password-input';
import { isApiError } from '@/lib/api/errors';
import { SESSION_KEY } from '@/lib/auth/session';
import { deleteAccount, EXPORTS_KEY, startExport, useConsents, useExports, useSetConsents, type DataExport } from '@/lib/customer/account';
import { customerErrorMessage } from '@/lib/customer/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import type { MessageKey } from '@/i18n/translate';
import { useLocale, useT } from '@/i18n/client';

const ERRORS: Partial<Record<string, MessageKey>> = {
  ACCOUNT_HAS_OPEN_ORDERS: 'customer.privacy.errors.ACCOUNT_HAS_OPEN_ORDERS',
  ACCOUNT_IS_OWNER: 'customer.privacy.errors.ACCOUNT_IS_OWNER',
  ACCOUNT_IS_ADMIN: 'customer.privacy.errors.ACCOUNT_IS_ADMIN',
  REAUTH_FAILED: 'customer.privacy.errors.REAUTH_FAILED',
  REAUTH_REQUIRED: 'customer.privacy.errors.REAUTH_REQUIRED',
  EXPORT_IN_PROGRESS: 'customer.privacy.errors.EXPORT_IN_PROGRESS',
};

const EXPORT_TONE = { pending: 'progress', ready: 'success', failed: 'danger', expired: 'neutral' } as const;

function Card({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <h2 id={id} className="text-h3 font-bold text-ink-900">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** C17 — consents, a copy of my data, and deleting the account (both confirmed with the password). */
export function PrivacyView() {
  const t = useT();
  const [deleted, setDeleted] = useState(false);
  if (deleted) {
    return (
      <div className="flex flex-col gap-2 py-10 text-center">
        <h1 className="text-h1 font-bold text-ink-900">{t('customer.privacy.deletedTitle')}</h1>
        <p className="text-body text-ink-600">{t('customer.privacy.deletedBody')}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h1 font-bold text-ink-900">{t('customer.privacy.title')}</h1>
      <ConsentsCard />
      <ExportCard />
      <DeleteCard onDeleted={() => setDeleted(true)} />
    </div>
  );
}

export function ConsentsCard() {
  const t = useT();
  const locale = useLocale();
  const consents = useConsents();
  const setConsents = useSetConsents();
  const get = (type: 'analytics' | 'marketing') => consents.data?.find((c) => c.type === type);
  const changed = consents.data
    ?.map((c) => c.updatedAt)
    .filter((d): d is string => !!d)
    .sort()
    .at(-1);
  const save = (patch: { analytics?: boolean; marketing?: boolean }) =>
    setConsents.mutate(patch, {
      onSuccess: () => toast.success({ title: t('customer.privacy.saved') }),
      onError: (err) => toast.error({ title: customerErrorMessage(t, err) }),
    });

  return (
    <Card id="consents-title" title={t('customer.privacy.consents')}>
      {consents.isPending ? (
        <Skeleton className="h-20" />
      ) : (
        <>
          <Switch
            label={t('customer.privacy.analytics')}
            description={t('customer.privacy.analyticsBody')}
            checked={get('analytics')?.granted ?? false}
            disabled={setConsents.isPending || consents.isError}
            onCheckedChange={(analytics) => save({ analytics })}
          />
          <Switch
            label={t('customer.privacy.marketing')}
            description={t('customer.privacy.marketingBody')}
            checked={get('marketing')?.granted ?? false}
            disabled={setConsents.isPending || consents.isError}
            onCheckedChange={(marketing) => save({ marketing })}
          />
          {changed ? <p className="text-caption text-ink-600">{t('customer.privacy.lastChanged', { date: formatDate(changed, locale) })}</p> : null}
        </>
      )}
    </Card>
  );
}

function ExportCard() {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const exports = useExports();
  const [open, setOpen] = useState(false);

  return (
    <Card id="export-title" title={t('customer.privacy.data')}>
      <p className="text-body text-ink-800">{t('customer.privacy.dataBody')}</p>
      {exports.data?.length ? (
        <ul className="flex flex-col divide-y divide-border-subtle rounded-md border border-border-subtle">
          {exports.data.map((e: DataExport) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-body">
              <span className="flex-1 text-ink-800">{t('customer.privacy.requested', { date: formatDateTime(e.createdAt, locale) })}</span>
              <Badge tone={EXPORT_TONE[e.status]} size="sm">
                {t(`customer.privacy.export.${e.status}`)}
              </Badge>
              {e.status === 'ready' && e.downloadUrl ? (
                <>
                  {e.expiresAt ? (
                    <span className="text-caption text-ink-600">{t('customer.privacy.expires', { date: formatDate(e.expiresAt, locale) })}</span>
                  ) : null}
                  <Button asChild size="sm" variant="secondary">
                    <a href={e.downloadUrl} download>
                      <Download aria-hidden />
                      {t('customer.privacy.download')}
                    </a>
                  </Button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <Button variant="outline" className="self-start" onClick={() => setOpen(true)} disabled={exports.data?.some((e) => e.status === 'pending')}>
        {t('customer.privacy.requestExport')}
      </Button>
      <PasswordDialog
        open={open}
        onOpenChange={setOpen}
        title={t('customer.privacy.exportTitle')}
        body={t('customer.privacy.exportBody')}
        confirm={t('customer.privacy.requestExport')}
        action={async (password) => {
          await startExport(password);
          await queryClient.invalidateQueries({ queryKey: EXPORTS_KEY });
          toast.success({ title: t('customer.privacy.exportStarted') });
        }}
      />
    </Card>
  );
}

function DeleteCard({ onDeleted }: { onDeleted: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  return (
    <Card id="delete-title" title={t('customer.privacy.delete')}>
      <p className="text-body text-ink-800">{t('customer.privacy.deleteBody')}</p>
      <Button variant="outline" className="self-start border-danger text-danger-ink hover:bg-danger-tint" onClick={() => setOpen(true)}>
        {t('customer.privacy.deleteButton')}
      </Button>
      <PasswordDialog
        open={open}
        onOpenChange={setOpen}
        danger
        title={t('customer.privacy.deleteTitle')}
        body={t('customer.privacy.deleteConfirm')}
        confirm={t('customer.privacy.deleteButton')}
        action={async (password) => {
          await deleteAccount(password);
          queryClient.setQueryData(SESSION_KEY, null);
          queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
          onDeleted();
        }}
      />
    </Card>
  );
}

function PasswordDialog({
  open,
  onOpenChange,
  title,
  body,
  confirm,
  danger,
  action,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: string;
  confirm: string;
  danger?: boolean;
  action: (password: string) => Promise<void>;
}) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!password) return setError(t('customer.privacy.errors.REAUTH_REQUIRED'));
    setBusy(true);
    setError(null);
    try {
      await action(password);
      setPassword('');
      onOpenChange(false);
    } catch (err) {
      setError(isApiError(err) && err.status === 401 ? t('customer.privacy.errors.REAUTH_FAILED') : customerErrorMessage(t, err, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setPassword('');
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        size="sm"
        title={title}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={submit}>
              {confirm}
            </Button>
          </>
        }
      >
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <p className="text-body text-ink-800">{body}</p>
          <FormError message={error} />
          <Field label={t('customer.privacy.password')}>
            <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </form>
      </DialogContent>
    </Dialog>
  );
}
