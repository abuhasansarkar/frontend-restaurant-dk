'use client';

import Link from 'next/link';
import { useState } from 'react';
import { MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api/client';
import { authErrorView, formatCountdown } from '@/lib/auth/errors';
import { useHref, useT } from '@/i18n/client';
import { AuthCard } from './auth-card';
import { FormError } from './form-error';
import { OtpInput } from './otp-input';
import { useCountdown } from './use-countdown';

const RESEND_SECONDS = 60;

/** "Check your email" + the 6-digit code from the verification email (AU02 §6, AU03). */
export function VerifyEmailCode({
  email,
  next,
  loginPath = '/login',
}: {
  email: string;
  next?: string | null;
  /** The sign-in page to continue on (`/merchant/login` for a new business account). */
  loginPath?: string;
}) {
  const t = useT();
  const href = useHref();
  const resendTimer = useCountdown();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);

  async function verify(value: string) {
    if (busy) return;
    if (value.length !== 6) {
      setError(t('auth.errors.codeLength', { n: 6 }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.POST('/api/v1/auth/verify-email/code', { body: { email, code: value } });
      setVerified(true);
    } catch (err) {
      setError(authErrorView(t, err).message);
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    try {
      await api.POST('/api/v1/auth/verify-email/resend', { body: { email } });
      toast.success({ title: t('auth.verify.resent') });
      setCode('');
      setError(null);
      resendTimer.start(RESEND_SECONDS);
    } catch (err) {
      const view = authErrorView(t, err);
      if (view.retryAfter) resendTimer.start(view.retryAfter);
      setError(view.message);
    }
  }

  if (verified) return <EmailVerified next={next} loginPath={loginPath} />;

  return (
    <AuthCard
      icon={<MailCheck />}
      title={t('auth.verify.checkEmailTitle')}
      subtitle={<span id="verify-help">{t('auth.verify.checkEmailBody', { email })}</span>}
    >
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          void verify(code);
        }}
        className="flex flex-col gap-5"
      >
        <FormError message={error} />
        <span id="verify-label" className="sr-only">
          {t('auth.codeLabel')}
        </span>
        <OtpInput
          value={code}
          onChange={setCode}
          onComplete={verify}
          labelledBy="verify-label"
          describedBy="verify-help"
          invalid={!!error}
          disabled={busy}
          autoFocus
        />
        <Button type="submit" size="lg" block loading={busy}>
          {t('auth.verify.submit')}
        </Button>
        <Button type="button" variant="link" disabled={resendTimer.active} onClick={resend} className="self-center">
          {resendTimer.active ? t('auth.verify.resendIn', { time: formatCountdown(resendTimer.left) }) : t('auth.verify.resend')}
        </Button>
        <Link href={href(loginPath)} className="self-center text-caption text-ink-600 hover:underline">
          {t('auth.reset.back')}
        </Link>
      </form>
    </AuthCard>
  );
}

export function EmailVerified({ next, loginPath = '/login' }: { next?: string | null; loginPath?: string }) {
  const t = useT();
  const href = useHref();
  return (
    <AuthCard icon={<MailCheck />} title={t('auth.verify.verifiedTitle')} subtitle={t('auth.verify.verifiedBody')}>
      <Button asChild size="lg" block>
        <Link href={href(`${loginPath}${next ? `?next=${encodeURIComponent(next)}` : ''}`)}>{t('auth.login.submit')}</Link>
      </Button>
    </AuthCard>
  );
}
