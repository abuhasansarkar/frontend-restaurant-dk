'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { MailX } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/lib/api/client';
import { authErrorView } from '@/lib/auth/errors';
import { useT } from '@/i18n/client';
import { AuthCard } from './auth-card';
import { FormError } from './form-error';
import { EmailVerified, VerifyEmailCode } from './verify-email-code';

type State = 'verifying' | 'verified' | 'invalid';

/** `/verify?token=` — the link from the verification email (AU03). */
export function VerifyEmailLink() {
  const t = useT();
  const token = useSearchParams().get('token');
  const [state, setState] = useState<State>(token ? 'verifying' : 'invalid');
  const started = useRef(false);

  useEffect(() => {
    // Run once even under StrictMode's double effect: tokens are single-use.
    if (!token || started.current) return;
    started.current = true;
    api
      .POST('/api/v1/auth/verify-email', { body: { token } })
      .then(() => setState('verified'))
      .catch(() => setState('invalid'));
  }, [token]);

  if (state === 'verifying') {
    return (
      <AuthCard title={t('auth.verify.verifying')}>
        <div className="flex justify-center py-4">
          <Spinner label={t('common.loading')} className="size-8 text-brand-700" />
        </div>
      </AuthCard>
    );
  }
  if (state === 'verified') return <EmailVerified />;
  return <ResendLink missingToken={!token} />;
}

function ResendLink({ missingToken }: { missingToken: boolean }) {
  const t = useT();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const schema = z.object({ email: z.email(t('auth.errors.emailInvalid')) });
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { email: '' } });

  if (sentTo) return <VerifyEmailCode email={sentTo} />;

  return (
    <AuthCard
      icon={<MailX />}
      title={t('auth.verify.linkInvalidTitle')}
      subtitle={missingToken ? t('auth.verify.missingToken') : t('auth.verify.linkInvalidBody')}
    >
      <form
        method="post"
        noValidate
        className="flex flex-col gap-5"
        onSubmit={form.handleSubmit(async ({ email }) => {
          setError(null);
          try {
            await api.POST('/api/v1/auth/verify-email/resend', { body: { email } });
            setSentTo(email);
          } catch (err) {
            setError(authErrorView(t, err).message);
          }
        })}
      >
        <FormError message={error} />
        <Field label={t('auth.email')} error={form.formState.errors.email?.message}>
          <Input type="email" autoComplete="email" size="lg" {...form.register('email')} />
        </Field>
        <Button type="submit" size="lg" block loading={form.formState.isSubmitting}>
          {t('auth.verify.sendNewLink')}
        </Button>
      </form>
    </AuthCard>
  );
}
