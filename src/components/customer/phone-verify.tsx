'use client';

import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { FormError } from '@/components/auth/form-error';
import { OtpInput } from '@/components/auth/otp-input';
import { useCountdown } from '@/components/auth/use-countdown';
import { api, type Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { authErrorView, formatCountdown } from '@/lib/auth/errors';
import { normalisePhone } from '@/lib/customer/checkout';
import { formatPhone } from '@/lib/format';
import { useLocale, useT } from '@/i18n/client';

type Purpose = 'verify_phone' | 'guest_checkout';
type VerifyResult = Schemas['Session'] | { guest: { phone: string } };

const PHONE_CODES = ['PHONE_INVALID', 'PHONE_IN_USE', 'SMS_UNAVAILABLE', 'OTP_RATE_LIMITED'] as const;

/**
 * Mobile number + SMS code (C08 contact). `verify_phone` adds a verified number to the signed-in
 * account; `guest_checkout` sets the guest cookie the API needs to place a guest order.
 */
export function PhoneVerify({
  purpose,
  initialPhone,
  verifiedPhone,
  onVerified,
  onChange,
}: {
  purpose: Purpose;
  initialPhone?: string | null;
  /** Shown as done (with "change") when set. */
  verifiedPhone: string | null;
  onVerified: (result: VerifyResult, phone: string) => void;
  /** The user wants to use another number. */
  onChange: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const countdown = useCountdown();
  const [phone, setPhone] = useState(initialPhone ?? '');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function message(err: unknown) {
    const code = isApiError(err) ? PHONE_CODES.find((c) => c === err.code) : undefined;
    if (code) return t(`customer.checkout.phoneErrors.${code}`);
    const view = authErrorView(t, err);
    if (view.retryAfter) countdown.start(view.retryAfter);
    return view.message;
  }

  async function send() {
    const normalised = normalisePhone(phone);
    if (!/^\+\d{8,15}$/.test(normalised)) {
      setError(t('customer.checkout.phoneErrors.PHONE_INVALID'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.POST('/api/v1/auth/otp/request', { body: { phone: normalised, purpose, locale } });
      setSentTo(data?.phone ?? normalised);
      setCode('');
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(value: string) {
    if (!sentTo || value.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.POST('/api/v1/auth/otp/verify', { body: { phone: sentTo, purpose, code: value } });
      onVerified(data as VerifyResult, sentTo);
      setSentTo(null);
    } catch (err) {
      setError(message(err));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  if (verifiedPhone) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="tnum inline-flex items-center gap-2 text-body text-ink-900">
          <CheckCircle2 aria-hidden className="size-5 text-success" />
          {formatPhone(verifiedPhone)}
          <span className="text-caption font-semibold text-success-ink">{t('customer.checkout.verified')}</span>
        </p>
        <Button variant="link" onClick={onChange}>
          {t('customer.checkout.changePhone')}
        </Button>
      </div>
    );
  }

  const blocked = countdown.active;
  return (
    <div className="flex flex-col gap-3">
      <FormError message={blocked ? t('auth.errors.rateLimited', { time: formatCountdown(countdown.left) }) : error} />
      {!sentTo ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t('customer.checkout.phone')} className="min-w-56 flex-1">
              <Input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                placeholder={t('customer.checkout.phonePlaceholder')}
                onChange={(e) => setPhone(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
            </Field>
            <Button variant="secondary" loading={busy} disabled={blocked} onClick={send}>
              {t('customer.checkout.sendCode')}
            </Button>
          </div>
          <p className="text-caption text-ink-600">{t('customer.checkout.phoneHint')}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p id="otp-help" className="text-body text-ink-800">
            {t('customer.checkout.codeSent', { phone: formatPhone(sentTo) })}
          </p>
          <span id="otp-label" className="sr-only">
            {t('customer.checkout.codeLabel')}
          </span>
          <OtpInput
            value={code}
            onChange={setCode}
            onComplete={verify}
            labelledBy="otp-label"
            describedBy="otp-help"
            invalid={!!error}
            disabled={busy || blocked}
            autoFocus
          />
          <div className="flex flex-wrap gap-3">
            <Button loading={busy} disabled={code.length !== 6 || blocked} onClick={() => verify(code)}>
              {t('customer.checkout.verify')}
            </Button>
            <Button variant="ghost" disabled={busy || blocked} onClick={send}>
              {t('customer.checkout.resend')}
            </Button>
            <Button variant="link" onClick={() => setSentTo(null)}>
              {t('customer.checkout.changePhone')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
