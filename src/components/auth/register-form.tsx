'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input, NativeSelect } from '@/components/ui/field';
import { api } from '@/lib/api/client';
import { authErrorView, formatCountdown } from '@/lib/auth/errors';
import { safeNext } from '@/lib/auth/session';
import { useHref, useLocale, useT } from '@/i18n/client';
import { AuthCard } from './auth-card';
import { GoogleSignIn } from './google-sign-in';
import { PortalBadge } from './auth-split';
import { FormError } from './form-error';
import { PasswordInput } from './password-input';
import { PasswordStrength } from './password-strength';
import { useCountdown } from './use-countdown';
import { VerifyEmailCode } from './verify-email-code';

/**
 * Create account (AU02). The backend answers the same way whether or not the email is taken
 * (no enumeration) and does not sign in: the user confirms the emailed code, then signs in.
 * `merchant` (the business sign-up): the same person account, then the owner application with
 * the CVR number (M01) after signing in on the business page.
 */
export function RegisterForm({ variant = 'customer' }: { variant?: 'customer' | 'merchant' }) {
  const t = useT();
  const href = useHref();
  const locale = useLocale();
  const business = variant === 'merchant';
  const requested = safeNext(useSearchParams().get('next'));
  const next = business ? '/merchant/apply' : requested;
  const loginPath = business ? '/merchant/login' : '/login';
  const countdown = useCountdown();
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const name = z.string().trim().min(1, t('auth.errors.required')).max(80, t('auth.errors.nameTooLong'));
  const schema = z.object({
    firstName: name,
    lastName: name,
    email: z.email(t('auth.errors.emailInvalid')),
    password: z.string().min(10, t('auth.errors.TOO_SHORT')).max(128, t('auth.errors.TOO_LONG')),
    locale: z.enum(['da', 'en']),
  });
  type Values = z.infer<typeof schema>;
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '', locale },
  });
  const { errors, isSubmitting } = form.formState;
  const password = useWatch({ control: form.control, name: 'password' });

  async function onSubmit(values: Values) {
    setFormError(null);
    try {
      await api.POST('/api/v1/auth/register', { body: values });
      setSentTo(values.email);
    } catch (error) {
      const view = authErrorView(t, error);
      if (view.retryAfter) countdown.start(view.retryAfter);
      if (view.field === 'password' || view.field === 'email') {
        form.setError(view.field, { message: view.message }, { shouldFocus: true });
      } else setFormError(view.message);
    }
  }

  if (sentTo) return <VerifyEmailCode email={sentTo} next={next} loginPath={loginPath} />;

  return (
    <AuthCard
      badge={<PortalBadge portal={business ? 'merchant' : 'customer'} />}
      title={t(business ? 'auth.merchant.registerTitle' : 'auth.register.title')}
      subtitle={t(business ? 'auth.merchant.registerSubtitle' : 'auth.register.subtitle')}
      footer={
        <div className="flex flex-col gap-2">
          <p>
            {t('auth.register.haveAccount')}{' '}
            <Link
              href={href(business ? loginPath : `/login${next ? `?next=${encodeURIComponent(next)}` : ''}`)}
              className="font-semibold text-brand-800 hover:underline"
            >
              {t('auth.login.submit')}
            </Link>
          </p>
          <p className="text-caption">
            {t(business ? 'auth.portal.orderingFood' : 'auth.portal.areYouBusiness')}{' '}
            <Link href={href(business ? '/register' : '/merchant/register')} className="font-semibold text-brand-800 hover:underline">
              {t(business ? 'auth.portal.customerRegister' : 'auth.portal.businessRegister')}
            </Link>
          </p>
        </div>
      }
    >
      <form method="post" onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
        <FormError message={countdown.active ? t('auth.errors.rateLimited', { time: formatCountdown(countdown.left) }) : formError} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('auth.firstName')} error={errors.firstName?.message} required>
            <Input autoComplete="given-name" size="lg" {...form.register('firstName')} />
          </Field>
          <Field label={t('auth.lastName')} error={errors.lastName?.message} required>
            <Input autoComplete="family-name" size="lg" {...form.register('lastName')} />
          </Field>
        </div>
        <Field label={t('auth.email')} error={errors.email?.message} required>
          <Input type="email" autoComplete="email" inputMode="email" size="lg" {...form.register('email')} />
        </Field>
        <Field label={t('auth.password')} error={errors.password?.message} hint={t('auth.register.passwordHint')} required>
          <PasswordInput autoComplete="new-password" size="lg" {...form.register('password')} />
        </Field>
        <PasswordStrength password={password} />
        <Field label={t('auth.language')}>
          <NativeSelect size="lg" {...form.register('locale')}>
            <option value="da">{t('common.danish')}</option>
            <option value="en">{t('common.english')}</option>
          </NativeSelect>
        </Field>
        <p className="text-caption text-ink-600">
          {t('auth.register.legalPrefix')}{' '}
          <Link href={href('/terms')} className="font-semibold text-brand-800 underline">
            {t('auth.register.terms')}
          </Link>{' '}
          {t('auth.register.and')}{' '}
          <Link href={href('/privacy')} className="font-semibold text-brand-800 underline">
            {t('auth.register.privacy')}
          </Link>
          .
        </p>
        <Button type="submit" size="lg" block loading={isSubmitting} disabled={countdown.active}>
          {t('auth.register.submit')}
        </Button>
      </form>
      {!business ? (
        <div className="mt-5">
          <GoogleSignIn next={next} />
        </div>
      ) : null}
    </AuthCard>
  );
}
