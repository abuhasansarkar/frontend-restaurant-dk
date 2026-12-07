'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { api, type Schemas } from '@/lib/api/client';
import { authErrorView } from '@/lib/auth/errors';
import { useSession } from '@/lib/auth/session';
import { useCompleteSignIn } from '@/lib/auth/use-complete-sign-in';
import { useHref, useT } from '@/i18n/client';
import { AuthCard } from './auth-card';
import { FormError } from './form-error';
import { PasswordInput } from './password-input';
import { PasswordStrength } from './password-strength';

/**
 * `/staff/invite?token=` — accept a staff invitation (AU05). Signed in: one click links the invite
 * to the account. Signed out: create the account here, or sign in first and come back.
 * The backend has no invite-preview endpoint yet, so the restaurant and role are shown after
 * accepting (README §4 gap).
 */
export function InviteForm() {
  const t = useT();
  const href = useHref();
  const token = useSearchParams().get('token') ?? '';
  const session = useSession();
  const completeSignIn = useCompleteSignIn();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const self = `/staff/invite?token=${encodeURIComponent(token)}`;

  const schema = z.object({
    firstName: z.string().trim().min(1, t('auth.errors.required')).max(80, t('auth.errors.nameTooLong')),
    lastName: z.string().trim().max(80, t('auth.errors.nameTooLong')),
    email: z.email(t('auth.errors.emailInvalid')),
    password: z.string().min(10, t('auth.errors.TOO_SHORT')).max(128, t('auth.errors.TOO_LONG')),
  });
  type Values = z.infer<typeof schema>;
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '' },
  });
  const password = useWatch({ control: form.control, name: 'password' });

  async function accept(body: Partial<Values>) {
    setError(null);
    setBusy(true);
    try {
      const { data } = await api.POST('/api/v1/auth/staff/accept-invite', {
        body: { token, ...body, ...(body.lastName === '' ? { lastName: undefined } : {}) },
      });
      await completeSignIn(data as Schemas['Session']);
    } catch (err) {
      const view = authErrorView(t, err);
      if (view.field === 'password' || view.field === 'email') form.setError(view.field, { message: view.message });
      else setError(view.message);
      setBusy(false);
    }
  }

  if (!token) {
    return <AuthCard icon={<UserPlus />} title={t('auth.invite.title')} subtitle={t('auth.invite.invalid')} />;
  }

  if (session.isPending) {
    return (
      <AuthCard icon={<UserPlus />} title={t('auth.invite.title')}>
        <Skeleton className="h-12" />
      </AuthCard>
    );
  }

  if (session.data) {
    return (
      <AuthCard
        icon={<UserPlus />}
        title={t('auth.invite.title')}
        subtitle={t('auth.invite.existingSignedIn', { email: session.data.user.email ?? '' })}
      >
        <div className="flex flex-col gap-4">
          <FormError message={error} />
          <Button size="lg" block loading={busy} onClick={() => accept({})}>
            {t('auth.invite.submit')}
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      icon={<UserPlus />}
      title={t('auth.invite.title')}
      subtitle={t('auth.invite.intro')}
      footer={
        <>
          {t('auth.invite.existing')}{' '}
          <Link href={href(`/login?next=${encodeURIComponent(self)}`)} className="font-semibold text-brand-800 hover:underline">
            {t('auth.invite.existingAction')}
          </Link>
        </>
      }
    >
      <form method="post" noValidate className="flex flex-col gap-5" onSubmit={form.handleSubmit((values) => accept(values))}>
        <FormError message={error} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('auth.firstName')} error={form.formState.errors.firstName?.message} required>
            <Input autoComplete="given-name" size="lg" {...form.register('firstName')} />
          </Field>
          <Field label={t('auth.lastName')} error={form.formState.errors.lastName?.message} optionalText={t('common.optional')}>
            <Input autoComplete="family-name" size="lg" {...form.register('lastName')} />
          </Field>
        </div>
        <Field label={t('auth.email')} error={form.formState.errors.email?.message} required>
          <Input type="email" autoComplete="email" inputMode="email" size="lg" {...form.register('email')} />
        </Field>
        <Field label={t('auth.password')} error={form.formState.errors.password?.message} hint={t('auth.register.passwordHint')} required>
          <PasswordInput autoComplete="new-password" size="lg" {...form.register('password')} />
        </Field>
        <PasswordStrength password={password} />
        <Button type="submit" size="lg" block loading={busy}>
          {t('auth.invite.submit')}
        </Button>
      </form>
    </AuthCard>
  );
}
