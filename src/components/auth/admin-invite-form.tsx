'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api/client';
import { authErrorView, formatCountdown } from '@/lib/auth/errors';
import { useHref, useT } from '@/i18n/client';
import { AuthCard } from './auth-card';
import { FormError } from './form-error';
import { OtpInput } from './otp-input';
import { PasswordInput } from './password-input';
import { PasswordStrength } from './password-strength';
import { QrCode } from './qr-code';
import { useCountdown } from './use-countdown';

/** `JBSWY3DPEHPK3PXP` → `JBSW Y3DP EHPK 3PXP`, easier to type into an authenticator app. */
export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})(?=.)/g, '$1 ');
}

/**
 * SA02 — `/admin-invite?token=`, the link in the admin invitation email. Step 1 enrols the
 * authenticator app (a new secret per visit until accepted); step 2 proves it with a code and
 * sets the password (new account) or confirms the current one (existing account).
 */
export function AdminInviteForm() {
  const t = useT();
  const href = useHref();
  const token = useSearchParams().get('token') ?? '';
  const countdown = useCountdown();
  const [firstName, setFirstName] = useState<string | null>(null);
  const [lastName, setLastName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<{ form?: string; password?: string; code?: string; firstName?: string }>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ email: string; role: string } | null>(null);

  // Each call issues a new secret, so never refetch on focus or retry silently.
  const enrol = useQuery({
    queryKey: ['admin-invite', 'enrol', token],
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => (await api.POST('/api/v1/auth/admin-invite/enrol', { body: { token } })).data!,
  });

  if (!token) return <AuthCard icon={<ShieldCheck />} title={t('auth.adminInvite.title')} subtitle={t('auth.adminInvite.invalid')} />;

  if (done) {
    return (
      <AuthCard
        icon={<CheckCircle2 />}
        title={t('auth.adminInvite.doneTitle')}
        subtitle={t('auth.adminInvite.doneBody', { email: done.email, role: t(`role.${done.role}` as 'role.super') })}
      >
        <Button asChild size="lg" block>
          <Link href={href('/admin/login')}>{t('auth.adminInvite.signIn')}</Link>
        </Button>
      </AuthCard>
    );
  }

  if (enrol.isPending) {
    return (
      <AuthCard icon={<ShieldCheck />} title={t('auth.adminInvite.title')}>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-6" />
          <Skeleton className="h-24" />
          <Skeleton className="h-12" />
        </div>
      </AuthCard>
    );
  }

  if (enrol.isError) {
    return (
      <AuthCard icon={<ShieldCheck />} title={t('auth.adminInvite.title')}>
        <FormError message={authErrorView(t, enrol.error).message} />
      </AuthCard>
    );
  }

  const invite = enrol.data;
  const first = firstName ?? invite.firstName ?? '';
  const last = lastName ?? invite.lastName ?? '';

  async function copySecret() {
    try {
      await navigator.clipboard.writeText(invite.secret);
      toast.success({ title: t('auth.adminInvite.copied') });
    } catch {
      /* Clipboard blocked: the key stays visible and selectable. */
    }
  }

  async function accept() {
    const next: typeof errors = {};
    if (!invite.existingAccount && !first.trim()) next.firstName = t('auth.errors.required');
    if (!password) next.password = t('auth.errors.required');
    else if (!invite.existingAccount && password.length < 10) next.password = t('auth.errors.TOO_SHORT');
    if (code.length !== 6) next.code = t('auth.errors.codeLength', { n: 6 });
    setErrors(next);
    if (Object.keys(next).length || busy) return;
    setBusy(true);
    try {
      const { data } = await api.POST('/api/v1/auth/admin-invite/accept', {
        body: {
          token,
          code,
          password,
          ...(invite.existingAccount ? {} : { firstName: first.trim(), ...(last.trim() ? { lastName: last.trim() } : {}) }),
        },
      });
      setDone(data!);
    } catch (err) {
      const view = authErrorView(t, err);
      if (view.retryAfter) countdown.start(view.retryAfter);
      if (view.field === 'password' || view.field === 'code') setErrors({ [view.field]: view.message });
      else setErrors({ form: view.message });
      if (view.field === 'code') setCode('');
      setBusy(false);
    }
  }

  return (
    <AuthCard
      icon={<ShieldCheck />}
      title={t('auth.adminInvite.title')}
      subtitle={t('auth.adminInvite.intro', { email: invite.email, role: t(`role.${invite.role}`) })}
      className="max-w-lg"
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void accept();
        }}
      >
        <FormError message={countdown.active ? t('auth.errors.rateLimited', { time: formatCountdown(countdown.left) }) : errors.form} />

        <section aria-labelledby="invite-step-1" className="flex flex-col gap-3">
          <h2 id="invite-step-1" className="text-body font-bold text-ink-900">
            {t('auth.adminInvite.step1')}
          </h2>
          <p className="text-body text-ink-700">{t('auth.adminInvite.step1Body')}</p>
          <div className="flex flex-col gap-2 rounded-md border border-border-subtle bg-surface-sunken p-4">
            <QrCode text={invite.otpauthUrl} label={t('auth.adminInvite.qr')} className="mb-2 w-full max-w-56 self-center rounded-md" />
            <span id="invite-secret-label" className="text-caption font-semibold text-ink-700">
              {t('auth.adminInvite.secret')}
            </span>
            <code aria-labelledby="invite-secret-label" className="tnum text-h3 font-semibold tracking-wider break-all text-ink-900 select-all">
              {groupSecret(invite.secret)}
            </code>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={copySecret}>
                <Copy aria-hidden />
                {t('auth.adminInvite.copy')}
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={invite.otpauthUrl}>
                  <ExternalLink aria-hidden />
                  {t('auth.adminInvite.openApp')}
                </a>
              </Button>
            </div>
          </div>
        </section>

        <section aria-labelledby="invite-step-2" className="flex flex-col gap-5">
          <h2 id="invite-step-2" className="text-body font-bold text-ink-900">
            {invite.existingAccount ? t('auth.adminInvite.step2Existing') : t('auth.adminInvite.step2New')}
          </h2>
          {invite.existingAccount ? (
            <p className="text-body text-ink-700">{t('auth.adminInvite.existingBody')}</p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t('auth.firstName')} error={errors.firstName} required>
                <Input autoComplete="given-name" size="lg" maxLength={80} value={first} onChange={(e) => setFirstName(e.target.value)} />
              </Field>
              <Field label={t('auth.lastName')} optionalText={t('common.optional')}>
                <Input autoComplete="family-name" size="lg" maxLength={80} value={last} onChange={(e) => setLastName(e.target.value)} />
              </Field>
            </div>
          )}
          {/* Lets password managers save the new credential against the right account. */}
          <input type="email" name="username" autoComplete="username" value={invite.email} readOnly hidden />
          <Field
            label={invite.existingAccount ? t('auth.adminInvite.currentPassword') : t('auth.password')}
            error={errors.password}
            hint={invite.existingAccount ? undefined : t('auth.register.passwordHint')}
            required
          >
            <PasswordInput
              autoComplete={invite.existingAccount ? 'current-password' : 'new-password'}
              size="lg"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {invite.existingAccount ? null : <PasswordStrength password={password} />}
          <div className="flex flex-col gap-2">
            <span id="invite-code-label" className="text-caption font-semibold text-ink-900">
              {t('auth.adminInvite.code')}
            </span>
            <OtpInput
              value={code}
              onChange={setCode}
              labelledBy="invite-code-label"
              describedBy={errors.code ? 'invite-code-error' : undefined}
              invalid={!!errors.code}
              disabled={busy || countdown.active}
            />
            {errors.code ? (
              <p id="invite-code-error" className="text-caption text-danger-ink">
                {errors.code}
              </p>
            ) : null}
          </div>
        </section>

        <Button type="submit" size="lg" block loading={busy} disabled={countdown.active}>
          {t('auth.adminInvite.submit')}
        </Button>
      </form>
    </AuthCard>
  );
}
