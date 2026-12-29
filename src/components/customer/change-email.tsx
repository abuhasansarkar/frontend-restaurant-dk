'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { OtpInput } from '@/components/auth/otp-input';
import { PasswordInput } from '@/components/auth/password-input';
import { api, type Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { authErrorView } from '@/lib/auth/errors';
import { useSetSession, type Session } from '@/lib/auth/session';
import type { MessageKey } from '@/i18n/translate';
import { useT } from '@/i18n/client';

const ERRORS: Partial<Record<string, MessageKey>> = {
  REAUTH_FAILED: 'customer.profile.emailErrors.wrongPassword',
  EMAIL_UNCHANGED: 'customer.profile.emailErrors.same',
  PASSWORD_REQUIRED: 'customer.profile.emailErrors.noPassword',
  EMAIL_IN_USE: 'customer.profile.emailErrors.inUse',
  ADMIN_ACCOUNT: 'customer.profile.emailErrors.admin',
};

/** F31: a new email counts once the 6-digit code sent to it is entered here. */
export function ChangeEmail({ pending, onDone }: { pending: string | null; onDone: () => void }) {
  const t = useT();
  const setSession = useSetSession();
  const [sentTo, setSentTo] = useState(pending);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const message = (err: unknown) => {
    const own = isApiError(err) ? ERRORS[err.code] : undefined;
    return own ? t(own) : authErrorView(t, err).message;
  };

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  const request = () => {
    setTried(true);
    if (!/^\S+@\S+\.\S+$/.test(email.trim()) || !password) return;
    void run(async () => {
      const { data } = await api.POST('/api/v1/me/email/change', { body: { email: email.trim(), password } });
      setSentTo(data!.email);
      setPassword('');
      setCode('');
    });
  };

  const confirm = (value: string) =>
    void run(async () => {
      const { data } = await api.POST('/api/v1/me/email/confirm', { body: { code: value } });
      setSession(data as Schemas['Session'] as Session);
      toast.success({ title: t('customer.profile.emailSaved') });
      onDone();
    });

  const cancel = () =>
    void run(async () => {
      if (sentTo) await api.DELETE('/api/v1/me/email/change');
      onDone();
    });

  if (sentTo) {
    return (
      <form
        className="flex max-w-md flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) confirm(code);
        }}
      >
        <p className="text-body text-ink-800">{t('customer.profile.emailCodeSent', { email: sentTo })}</p>
        <FormError message={error} />
        <div className="flex flex-col gap-1.5">
          <p id="email-code" className="text-caption font-semibold text-ink-900">
            {t('customer.profile.emailCode')}
          </p>
          <OtpInput value={code} onChange={setCode} onComplete={confirm} disabled={busy} labelledBy="email-code" autoFocus />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy} disabled={code.length !== 6}>
            {t('common.confirm')}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => (setSentTo(null), setCode(''), setError(null))}>
            {t('customer.profile.emailOther')}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>
            {t('customer.profile.emailCancel')}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form
      noValidate
      className="flex max-w-md flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        request();
      }}
    >
      <FormError message={error} />
      <Field label={t('customer.profile.newEmail')} required error={tried && !/^\S+@\S+\.\S+$/.test(email.trim()) ? t('auth.errors.emailInvalid') : undefined}>
        <Input type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field
        label={t('customer.profile.password')}
        hint={t('customer.profile.emailPasswordHint')}
        required
        error={tried && !password ? t('auth.errors.required') : undefined}
      >
        <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          {t('customer.profile.sendCode')}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={cancel}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
