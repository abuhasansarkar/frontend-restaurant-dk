'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useOnline } from '@/components/ui/states';
import { api, type Schemas } from '@/lib/api/client';
import { authErrorView, formatCountdown } from '@/lib/auth/errors';
import type { LoginPortal } from '@/lib/auth/session';
import { useCompleteSignIn } from '@/lib/auth/use-complete-sign-in';
import { useHref, useT } from '@/i18n/client';
import type { MessageKey } from '@/i18n/translate';
import { AuthCard } from './auth-card';
import { PortalBadge } from './auth-split';
import { FormError } from './form-error';
import { GoogleSignIn, useGoogleError } from './google-sign-in';
import { OtpInput } from './otp-input';
import { PasswordInput } from './password-input';
import { useCountdown } from './use-countdown';

export type LoginVariant = 'customer' | 'merchant' | 'driver' | 'admin';

const VARIANTS: Record<LoginVariant, { title: MessageKey; subtitle: MessageKey; portal: LoginPortal }> = {
  customer: { title: 'auth.login.title', subtitle: 'auth.login.subtitle', portal: 'customer' },
  merchant: { title: 'auth.merchant.title', subtitle: 'auth.merchant.subtitle', portal: 'merchant' },
  // Drivers are restaurant staff: the business portal, with their own landing page.
  driver: { title: 'auth.driver.title', subtitle: 'auth.driver.intro', portal: 'merchant' },
  admin: { title: 'auth.admin.title', subtitle: 'auth.admin.subtitle', portal: 'admin' },
};

/** Where an account refused with WRONG_PORTAL signs in instead. */
const OTHER_LOGIN = { admin: '/admin/login', customer: '/login' } as const;

type LoginResponse = Schemas['Session'] | { challenge: 'totp'; challengeToken: string };

const linkClass = 'font-semibold text-brand-800 hover:underline';

/**
 * Sign in with email + password (AU01, D01, AU07). Each page is its own portal: the API refuses
 * admin accounts on the customer and business pages and everyone else on the admin page. Admin
 * accounts get a TOTP challenge and continue on the second step in the same card.
 */
export function LoginForm({ variant = 'customer' }: { variant?: LoginVariant }) {
  const t = useT();
  const href = useHref();
  const online = useOnline();
  const next = useSearchParams().get('next');
  const completeSignIn = useCompleteSignIn();
  const countdown = useCountdown();
  const { portal } = VARIANTS[variant];
  const [formError, setFormError] = useState<string | null>(null);
  const [otherPortal, setOtherPortal] = useState<'admin' | 'customer' | null>(null);
  const [challenge, setChallenge] = useState<string | null>(null);
  // Back from Google with ?error= (customer page only).
  const googleError = useGoogleError();

  const schema = z.object({
    email: z.email(t('auth.errors.emailInvalid')),
    password: z.string().min(1, t('auth.errors.required')),
  });
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: z.infer<typeof schema>) {
    setFormError(null);
    setOtherPortal(null);
    try {
      const { data } = await api.POST('/api/v1/auth/login', { body: { ...values, portal } });
      const result = data as LoginResponse;
      if ('challenge' in result) {
        setChallenge(result.challengeToken);
        return;
      }
      await completeSignIn(result, next, portal);
    } catch (error) {
      const view = authErrorView(t, error);
      if (view.retryAfter) countdown.start(view.retryAfter);
      setFormError(view.message);
      setOtherPortal(view.portal ?? null);
      form.setValue('password', '');
    }
  }

  if (challenge) {
    return (
      <TotpStep
        challengeToken={challenge}
        onRestart={() => {
          setChallenge(null);
          form.reset({ email: form.getValues('email'), password: '' });
        }}
        onSuccess={(session) => completeSignIn(session, next, 'admin')}
      />
    );
  }

  const blocked = countdown.active || !online;
  const withNext = (path: string) => href(`${path}${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  return (
    <AuthCard
      badge={variant === 'driver' ? undefined : <PortalBadge portal={portal} />}
      title={t(VARIANTS[variant].title)}
      subtitle={t(VARIANTS[variant].subtitle)}
      footer={<LoginFooter variant={variant} withNext={withNext} />}
    >
      {variant === 'admin' ? <AdminRoles /> : null}
      <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <FormError
          message={
            countdown.active
              ? t('auth.errors.rateLimited', { time: formatCountdown(countdown.left) })
              : !online
                ? t('auth.errors.offline')
                : (formError ?? (variant === 'customer' ? googleError : null))
          }
        />
        {otherPortal && !countdown.active ? (
          <Link href={href(OTHER_LOGIN[otherPortal])} className={`-mt-3 text-caption ${linkClass}`}>
            {t(otherPortal === 'admin' ? 'auth.portal.goAdmin' : 'auth.portal.goCustomer')}
          </Link>
        ) : null}
        <Field label={t('auth.email')} error={errors.email?.message}>
          <Input type="email" autoComplete="username" inputMode="email" size="lg" readOnly={isSubmitting} {...form.register('email')} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <Field label={t('auth.password')} error={errors.password?.message}>
            <PasswordInput autoComplete="current-password" size="lg" readOnly={isSubmitting} {...form.register('password')} />
          </Field>
          <Link href={href('/reset')} className="self-end text-caption font-semibold text-brand-800 hover:underline">
            {t('auth.login.forgot')}
          </Link>
        </div>
        <Button type="submit" size="lg" block loading={isSubmitting} disabled={blocked}>
          {t('auth.login.submit')}
        </Button>
        {variant === 'merchant' || variant === 'driver' ? <p className="text-caption text-ink-500">{t('auth.login.staffHint')}</p> : null}
      </form>
      {/* Google is for customers; business and admin accounts sign in with email and password. */}
      {variant === 'customer' ? (
        <div className="mt-5">
          <GoogleSignIn next={next} />
        </div>
      ) : null}
    </AuthCard>
  );
}

/** The admin console's roles, so nobody mistakes this page for a restaurant or customer login. */
function AdminRoles() {
  const t = useT();
  return (
    <div className="mb-6 rounded-lg border border-border-subtle bg-surface-sunken p-3">
      <p className="text-caption font-semibold text-ink-800">{t('auth.admin.rolesTitle')}</p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {(['super', 'support', 'sales'] as const).map((role) => (
          <li key={role} className="rounded-full bg-surface px-2.5 py-0.5 text-caption font-semibold text-ink-800 ring-1 ring-border-subtle">
            {t(`auth.admin.roles.${role}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Links between the portals: customers ↔ businesses; the admin page links nowhere. */
function LoginFooter({ variant, withNext }: { variant: LoginVariant; withNext: (path: string) => string }) {
  const t = useT();
  const href = useHref();
  if (variant === 'customer')
    return (
      <div className="flex flex-col gap-2">
        <p>
          {t('auth.login.noAccount')}{' '}
          <Link href={withNext('/register')} className={linkClass}>
            {t('auth.login.createAccount')}
          </Link>
        </p>
        <p className="text-caption">
          {t('auth.portal.areYouBusiness')}{' '}
          <Link href={href('/merchant/login')} className={linkClass}>
            {t('auth.portal.businessLogin')}
          </Link>
        </p>
      </div>
    );
  if (variant === 'merchant')
    return (
      <div className="flex flex-col gap-2">
        <p>
          {t('auth.merchant.newBusiness')}{' '}
          <Link href={href('/merchant/register')} className={linkClass}>
            {t('auth.merchant.createBusiness')}
          </Link>
        </p>
        <p className="text-caption">
          {t('auth.portal.orderingFood')}{' '}
          <Link href={href('/login')} className={linkClass}>
            {t('auth.portal.customerLogin')}
          </Link>
        </p>
      </div>
    );
  return null;
}

/** Second step for admins (AU07): the 6-digit authenticator code; auto-submits on the 6th digit. */
function TotpStep({
  challengeToken,
  onRestart,
  onSuccess,
}: {
  challengeToken: string;
  onRestart: () => void;
  onSuccess: (session: Schemas['Session']) => Promise<void>;
}) {
  const t = useT();
  const countdown = useCountdown();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function verify(value: string) {
    if (value.length !== 6 || busy) {
      if (value.length !== 6) setError(t('auth.errors.codeLength', { n: 6 }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.POST('/api/v1/auth/admin/totp/verify', { body: { challengeToken, code: value } });
      await onSuccess(data as Schemas['Session']);
    } catch (err) {
      const view = authErrorView(t, err);
      if (view.retryAfter) countdown.start(view.retryAfter);
      setError(view.message);
      setCode('');
      setBusy(false);
    }
  }

  return (
    <AuthCard
      icon={<ShieldCheck />}
      title={t('auth.admin.totpTitle')}
      subtitle={<span id="totp-help">{t('auth.admin.totpBody')}</span>}
      footer={
        <button type="button" onClick={onRestart} className="font-semibold text-brand-800 hover:underline">
          {t('auth.admin.otherAccount')}
        </button>
      }
    >
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          void verify(code);
        }}
        className="flex flex-col gap-5"
      >
        <FormError message={countdown.active ? t('auth.errors.rateLimited', { time: formatCountdown(countdown.left) }) : error} />
        <span id="totp-label" className="sr-only">
          {t('auth.codeLabel')}
        </span>
        <OtpInput
          value={code}
          onChange={setCode}
          onComplete={verify}
          labelledBy="totp-label"
          describedBy="totp-help"
          invalid={!!error}
          disabled={busy || countdown.active}
          autoFocus
        />
        <Button type="submit" size="lg" block loading={busy} disabled={countdown.active}>
          {t('auth.admin.totpSubmit')}
        </Button>
      </form>
    </AuthCard>
  );
}
