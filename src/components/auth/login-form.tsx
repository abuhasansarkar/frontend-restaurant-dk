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
import { useCompleteSignIn } from '@/lib/auth/use-complete-sign-in';
import { useHref, useT } from '@/i18n/client';
import type { MessageKey } from '@/i18n/translate';
import { AuthCard } from './auth-card';
import { FormError } from './form-error';
import { OtpInput } from './otp-input';
import { PasswordInput } from './password-input';
import { useCountdown } from './use-countdown';

export type LoginVariant = 'customer' | 'driver' | 'admin';

const TITLES: Record<LoginVariant, { title: MessageKey; subtitle: MessageKey }> = {
  customer: { title: 'auth.login.title', subtitle: 'auth.login.subtitle' },
  driver: { title: 'auth.driver.title', subtitle: 'auth.driver.intro' },
  admin: { title: 'auth.admin.title', subtitle: 'auth.login.subtitle' },
};

type LoginResponse = Schemas['Session'] | { challenge: 'totp'; challengeToken: string };

/**
 * Sign in with email + password (AU01, D01, AU07). Admin accounts get a TOTP challenge and
 * continue on the second step in the same card.
 */
export function LoginForm({ variant = 'customer' }: { variant?: LoginVariant }) {
  const t = useT();
  const href = useHref();
  const online = useOnline();
  const next = useSearchParams().get('next');
  const completeSignIn = useCompleteSignIn();
  const countdown = useCountdown();
  const [formError, setFormError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<string | null>(null);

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
    try {
      const { data } = await api.POST('/api/v1/auth/login', { body: values });
      const result = data as LoginResponse;
      if ('challenge' in result) {
        setChallenge(result.challengeToken);
        return;
      }
      await completeSignIn(result, next);
    } catch (error) {
      const view = authErrorView(t, error);
      if (view.retryAfter) countdown.start(view.retryAfter);
      setFormError(view.message);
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
        onSuccess={(session) => completeSignIn(session, next)}
      />
    );
  }

  const blocked = countdown.active || !online;
  return (
    <AuthCard
      title={t(TITLES[variant].title)}
      subtitle={t(TITLES[variant].subtitle)}
      footer={
        variant === 'customer' ? (
          <>
            {t('auth.login.noAccount')}{' '}
            <Link href={href(`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`)} className="font-semibold text-brand-800 hover:underline">
              {t('auth.login.createAccount')}
            </Link>
          </>
        ) : undefined
      }
    >
      <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <FormError
          message={
            countdown.active
              ? t('auth.errors.rateLimited', { time: formatCountdown(countdown.left) })
              : !online
                ? t('auth.errors.offline')
                : formError
          }
        />
        <Field label={t('auth.email')} error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="username"
            inputMode="email"
            size="lg"
            readOnly={isSubmitting}
            {...form.register('email')}
          />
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
        {variant !== 'customer' ? <p className="text-caption text-ink-500">{t('auth.login.staffHint')}</p> : null}
      </form>
    </AuthCard>
  );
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
        <FormError
          message={countdown.active ? t('auth.errors.rateLimited', { time: formatCountdown(countdown.left) }) : error}
        />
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
