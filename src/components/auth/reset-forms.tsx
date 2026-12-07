'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { KeyRound, MailCheck } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { authErrorView, formatCountdown } from '@/lib/auth/errors';
import { SESSION_KEY } from '@/lib/auth/session';
import { useHref, useT } from '@/i18n/client';
import { AuthCard } from './auth-card';
import { FormError } from './form-error';
import { PasswordInput } from './password-input';
import { PasswordStrength } from './password-strength';
import { useCountdown } from './use-countdown';

/** `/reset` — request a reset link. Same answer whether or not the account exists (AU04 §8). */
export function ResetRequestForm() {
  const t = useT();
  const href = useHref();
  const countdown = useCountdown();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const schema = z.object({ email: z.email(t('auth.errors.emailInvalid')) });
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  const back = (
    <Link href={href('/login')} className="font-semibold text-brand-800 hover:underline">
      {t('auth.reset.back')}
    </Link>
  );

  if (sentTo) {
    return (
      <AuthCard icon={<MailCheck />} title={t('auth.verify.checkEmailTitle')} subtitle={t('auth.reset.sent', { email: sentTo })} footer={back} />
    );
  }

  return (
    <AuthCard icon={<KeyRound />} title={t('auth.reset.title')} subtitle={t('auth.reset.intro')} footer={back}>
      <form
        method="post"
        noValidate
        className="flex flex-col gap-5"
        onSubmit={form.handleSubmit(async ({ email }) => {
          setError(null);
          try {
            await api.POST('/api/v1/auth/password/forgot', { body: { email } });
            setSentTo(email);
          } catch (err) {
            const view = authErrorView(t, err);
            if (view.retryAfter) countdown.start(view.retryAfter);
            setError(view.message);
          }
        })}
      >
        <FormError
          message={countdown.active ? t('auth.errors.rateLimited', { time: formatCountdown(countdown.left) }) : error}
        />
        <Field label={t('auth.email')} error={form.formState.errors.email?.message}>
          <Input type="email" autoComplete="email" inputMode="email" size="lg" {...form.register('email')} />
        </Field>
        <Button type="submit" size="lg" block loading={form.formState.isSubmitting} disabled={countdown.active}>
          {t('auth.reset.submit')}
        </Button>
      </form>
    </AuthCard>
  );
}

/** `/reset` without a token asks for the email; with `?token=` it sets the new password. */
export function ResetPage() {
  const token = useSearchParams().get('token');
  return token ? <ResetPasswordForm token={token} /> : <ResetRequestForm />;
}

/**
 * `/reset?token=` — choose a new password. The backend revokes every session and does not sign
 * in, so the user continues to the sign-in page.
 */
export function ResetPasswordForm({ token }: { token: string }) {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [tokenInvalid, setTokenInvalid] = useState(false);
  const schema = z.object({
    password: z.string().min(10, t('auth.errors.TOO_SHORT')).max(128, t('auth.errors.TOO_LONG')),
  });
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { password: '' } });
  const password = useWatch({ control: form.control, name: 'password' });

  if (tokenInvalid) {
    return (
      <AuthCard icon={<KeyRound />} title={t('auth.verify.linkInvalidTitle')} subtitle={t('auth.errors.tokenInvalid')}>
        <Button asChild size="lg" block>
          <Link href={href('/reset')}>{t('auth.verify.sendNewLink')}</Link>
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard icon={<KeyRound />} title={t('auth.reset.newTitle')}>
      <form
        method="post"
        noValidate
        className="flex flex-col gap-5"
        onSubmit={form.handleSubmit(async ({ password: value }) => {
          setError(null);
          try {
            await api.POST('/api/v1/auth/password/reset', { body: { token, password: value } });
            queryClient.setQueryData(SESSION_KEY, null);
            toast.success({ title: t('auth.reset.done') });
            router.replace(href('/login'));
          } catch (err) {
            if (isApiError(err) && err.code === 'TOKEN_INVALID') {
              setTokenInvalid(true);
              return;
            }
            const view = authErrorView(t, err);
            if (view.field === 'password') form.setError('password', { message: view.message }, { shouldFocus: true });
            else setError(view.message);
          }
        })}
      >
        <FormError message={error} />
        <Field label={t('auth.newPassword')} error={form.formState.errors.password?.message} hint={t('auth.register.passwordHint')}>
          <PasswordInput autoComplete="new-password" size="lg" autoFocus {...form.register('password')} />
        </Field>
        <PasswordStrength password={password} />
        <Button type="submit" size="lg" block loading={form.formState.isSubmitting}>
          {t('auth.reset.newSubmit')}
        </Button>
      </form>
    </AuthCard>
  );
}
