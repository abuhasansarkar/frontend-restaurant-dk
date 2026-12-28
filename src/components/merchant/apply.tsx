'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, Check, CircleCheck, Clock, PencilLine, Search, Store } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { RequireSession } from '@/components/auth/require-session';
import { VerifyEmailCode } from '@/components/auth/verify-email-code';
import { isApiError } from '@/lib/api/errors';
import { MERCHANT_ME_KEY } from '@/components/shell/merchant-area';
import { SESSION_KEY, type Session } from '@/lib/auth/session';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import {
  applicationKey,
  createRestaurant,
  lookupCvr,
  MERCHANT_TERMS_VERSION,
  normalizeCvr,
  POS_GRACE_DAYS,
  SERIAL_PATTERN,
  submitApplication,
  useMyApplication,
  type ApplyInput,
  type CvrCompany,
  type MyApplication,
} from '@/lib/merchant/onboarding';
import { useHref, useLocale, useT } from '@/i18n/client';

const card = 'w-full rounded-xl border border-border-subtle bg-surface p-6 shadow-e2 sm:p-8';
const STEPS = ['company', 'contact', 'pos', 'terms', 'send'] as const;
type Step = (typeof STEPS)[number];

const APPLY_ERRORS = {
  CVR_INVALID: 'merchant.apply.errors.cvrInvalid',
  CVR_NOT_FOUND: 'merchant.apply.errors.cvrNotFound',
  CVR_NOT_ACTIVE: 'merchant.apply.errors.cvrNotActive',
  CVR_DETAILS_REQUIRED: 'merchant.apply.errors.detailsRequired',
  TERMS_NOT_ACCEPTED: 'merchant.apply.errors.terms',
  EMAIL_NOT_VERIFIED: 'merchant.apply.errors.emailNotVerified',
  MERCHANT_EXISTS: 'merchant.apply.errors.exists',
  MEMBER_OF_OTHER_MERCHANT: 'merchant.apply.errors.memberElsewhere',
  POS_SERIAL_INVALID: 'merchant.apply.errors.serialInvalid',
  POS_SERIAL_CLAIMED: 'merchant.apply.errors.serialClaimed',
  PHONE_INVALID: 'merchant.apply.errors.phone',
  MERCHANT_NOT_VERIFIED: 'merchant.apply.errors.notVerified',
} as const;

/** `/merchant/apply` (M01): the owner application, then its status (and the first restaurant). */
export function ApplyPage() {
  return (
    <RequireSession loginPath="/merchant/login" allow={(s) => s.user.kind === 'person' && !s.admin}>
      {(session) => <Apply session={session} />}
    </RequireSession>
  );
}

function Apply({ session }: { session: Session }) {
  const t = useT();
  const application = useMyApplication(session.user.emailVerified);
  const [again, setAgain] = useState(false);
  const staffElsewhere = session.memberships.find((m) => !m.isOwner);

  if (!session.user.emailVerified)
    return (
      <div className="flex w-full max-w-md flex-col gap-4">
        <Alert tone="info" title={t('merchant.apply.verifyFirst')} />
        <VerifyEmailCode email={session.user.email ?? ''} next="/merchant/apply" />
      </div>
    );
  if (application.isPending) return <Skeleton className="h-96 w-full max-w-2xl rounded-xl" />;
  if (application.isError) return <ErrorState error={application.error} onRetry={() => void application.refetch()} className={cn(card, 'max-w-2xl')} />;
  if (application.data && !(again && application.data.application.status === 'rejected'))
    return <Status app={application.data} session={session} onApplyAgain={() => setAgain(true)} />;
  if (staffElsewhere && !application.data)
    return (
      <div className={cn(card, 'max-w-lg')}>
        <h1 className="text-h2 font-bold text-ink-900">{t('merchant.apply.title')}</h1>
        <Alert tone="warning" className="mt-4" title={t('merchant.apply.staffElsewhere', { name: staffElsewhere.merchantName })} />
      </div>
    );
  return <Wizard session={session} />;
}

// ---- Wizard --------------------------------------------------------------------------------------

/** Where the company details come from: the CVR register, or typed by the applicant. */
type Source = 'register' | 'manual';

type Form = {
  source: Source;
  cvr: string;
  /** The answer from the register for `cvr`. */
  company: CvrCompany | null;
  /** The company the typed details were prefilled from, so switching tabs keeps later corrections. */
  prefilledFrom: string | null;
  legalName: string;
  street: string;
  postcode: string;
  city: string;
  phone: string;
  email: string;
  regNo: string;
  accountNo: string;
  serial: string;
  invoice: string;
  terms: boolean;
};

/** The "enter it yourself" tab, prefilled with what the register answered. */
function toManual(f: Form): Form {
  const c = f.company;
  if (!c || c.cvr === f.prefilledFrom) return { ...f, source: 'manual' };
  return { ...f, source: 'manual', prefilledFrom: c.cvr, legalName: c.name, ...c.address };
}

function Wizard({ session }: { session: Session }) {
  const t = useT();
  const href = useHref();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>('company');
  const [form, setForm] = useState<Form>({
    source: 'register',
    cvr: '',
    company: null,
    prefilledFrom: null,
    legalName: '',
    street: '',
    postcode: '',
    city: '',
    phone: '',
    email: session.user.email ?? '',
    regNo: '',
    accountNo: '',
    serial: '',
    invoice: '',
    terms: false,
  });
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [registerDown, setRegisterDown] = useState(false);
  const clearError = (key: keyof Form) => setErrors((e) => ({ ...e, [key]: undefined }));
  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    clearError(key);
    setForm((f) => ({ ...f, [key]: value }));
  };
  const index = STEPS.indexOf(step);
  const manual = form.source === 'manual';

  /** Switches tab. Details that were looked up are a starting point for typing them. */
  function chooseSource(source: Source) {
    setErrors({});
    setError(null);
    setRegisterDown(false);
    setForm((f) => (source === 'manual' ? toManual(f) : { ...f, source }));
  }

  async function lookup() {
    const cvr = normalizeCvr(form.cvr);
    if (!cvr) return setErrors({ cvr: t('merchant.apply.errors.cvrInvalid') });
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      const company = await lookupCvr(cvr);
      // The number or the tab changed while we waited: the answer is no longer about this form.
      const stillAsked = (f: Form) => f.source === 'register' && normalizeCvr(f.cvr) === cvr;
      if (company === 'unavailable') {
        setRegisterDown(true);
        setForm((f) => (stillAsked(f) ? toManual({ ...f, cvr, company: null }) : f));
      } else if (company.status !== 'active') {
        set('company', null);
        setErrors({ cvr: t('merchant.apply.errors.cvrNotActive') });
      } else setForm((f) => (stillAsked(f) ? { ...f, cvr, company } : f));
    } catch (e) {
      set('company', null);
      setErrors({ cvr: merchantErrorMessage(t, e, APPLY_ERRORS) });
    } finally {
      setBusy(false);
    }
  }

  /** Checks the current step; returns the field errors (empty = fine). */
  function check(s: Step): Partial<Record<keyof Form, string>> {
    const e: Partial<Record<keyof Form, string>> = {};
    if (s === 'company') {
      if (normalizeCvr(form.cvr) === null) e.cvr = t('merchant.apply.errors.cvrInvalid');
      else if (!manual && !form.company) e.cvr = t('merchant.apply.lookupFirst');
      if (manual) {
        if (form.legalName.trim().length < 2) e.legalName = t('merchant.apply.errors.required');
        if (form.street.trim().length < 2) e.street = t('merchant.apply.errors.required');
        if (!/^\d{4}$/.test(form.postcode)) e.postcode = t('merchant.apply.errors.postcode');
        if (form.city.trim().length < 2) e.city = t('merchant.apply.errors.required');
      }
    }
    if (s === 'contact') {
      if (form.phone.replace(/\D/g, '').length < 8) e.phone = t('merchant.apply.errors.phone');
      if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = t('merchant.apply.errors.email');
      if (form.regNo || form.accountNo) {
        if (!/^\d{4}$/.test(form.regNo)) e.regNo = t('merchant.apply.errors.regNo');
        if (!/^\d{4,10}$/.test(form.accountNo)) e.accountNo = t('merchant.apply.errors.accountNo');
      }
    }
    if (s === 'pos') {
      if (!SERIAL_PATTERN.test(form.serial.trim().toUpperCase())) e.serial = t('merchant.apply.errors.serialInvalid');
      if (!form.invoice.trim()) e.invoice = t('merchant.apply.errors.required');
    }
    if (s === 'terms' && !form.terms) e.terms = t('merchant.apply.errors.terms');
    return e;
  }

  function next() {
    // "Next" (or Enter) with a number that isn't looked up yet: look it up and show the company first.
    if (step === 'company' && !manual && !form.company) return busy ? undefined : void lookup();
    const e = check(step);
    setErrors(e);
    if (Object.keys(e).length) return;
    setStep(STEPS[index + 1]!);
  }

  async function send() {
    const firstBad = STEPS.slice(0, 4).find((s) => Object.keys(check(s)).length);
    if (firstBad) {
      setStep(firstBad);
      return setErrors(check(firstBad));
    }
    const input: ApplyInput = {
      cvr: normalizeCvr(form.cvr) ?? form.cvr,
      companyPhone: form.phone.trim(),
      ...(form.email.trim() ? { contactEmail: form.email.trim() } : {}),
      pos: { serialNo: form.serial.trim().toUpperCase(), invoiceNo: form.invoice.trim() },
      ...(form.regNo ? { bankAccount: { regNo: form.regNo, accountNo: form.accountNo } } : {}),
      ...(manual
        ? { manual: true, legalName: form.legalName.trim(), address: { street: form.street.trim(), postcode: form.postcode, city: form.city.trim() } }
        : {}),
    };
    setBusy(true);
    setError(null);
    try {
      const result = await submitApplication(input);
      toast.success({ title: t('merchant.apply.sent') });
      // Keep the answer: its `warnings` (e.g. an unknown serial) are not repeated by GET …/me.
      queryClient.setQueryData(applicationKey, result);
      void queryClient.invalidateQueries({ queryKey: SESSION_KEY });
    } catch (e) {
      setError(merchantErrorMessage(t, e, APPLY_ERRORS));
      // The register went down after the lookup: carry on with the same details, typed.
      if (isApiError(e) && e.code === 'CVR_DETAILS_REQUIRED') {
        setRegisterDown(true);
        setForm(toManual);
      }
      if (isApiError(e) && ['CVR_INVALID', 'CVR_NOT_FOUND', 'CVR_NOT_ACTIVE', 'CVR_DETAILS_REQUIRED', 'MERCHANT_EXISTS'].includes(e.code)) setStep('company');
      if (isApiError(e) && ['POS_SERIAL_INVALID', 'POS_SERIAL_CLAIMED'].includes(e.code)) setStep('pos');
      if (isApiError(e) && e.code === 'PHONE_INVALID') setStep('contact');
    } finally {
      setBusy(false);
    }
  }

  const cvrField = (
    <Field label={t('merchant.apply.cvr')} required error={errors.cvr} className="flex-1">
      <Input
        inputMode="numeric"
        autoComplete="off"
        maxLength={11}
        value={form.cvr}
        onChange={(e) => {
          clearError('cvr');
          setForm((f) => ({ ...f, cvr: e.target.value, company: null }));
        }}
      />
    </Field>
  );

  return (
    <div className="flex w-full max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-h1 font-bold text-ink-900">{t('merchant.apply.title')}</h1>
        <p className="mt-1 text-body-lg text-ink-700">{t('merchant.apply.intro')}</p>
      </div>
      <ol className="flex flex-wrap gap-x-2 gap-y-2" aria-label={t('merchant.apply.steps')}>
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span
              aria-current={s === step ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2 rounded-full border px-3 py-1 text-caption font-semibold',
                s === step
                  ? 'border-brand-600 bg-brand-50 text-ink-900'
                  : i < index
                    ? 'border-success-ink/30 text-success-ink'
                    : 'border-border-subtle text-ink-600',
              )}
            >
              {i < index ? <Check aria-hidden className="size-3.5" /> : <span className="tnum">{i + 1}</span>}
              {t(`merchant.apply.stepNames.${s}`)}
            </span>
          </li>
        ))}
      </ol>
      <form
        noValidate
        className={cn(card, 'flex flex-col gap-5')}
        onSubmit={(e) => {
          e.preventDefault();
          if (step === 'send') void send();
          else next();
        }}
      >
        <h2 className="text-h3 font-bold text-ink-900">
          {index + 1}. {t(`merchant.apply.stepNames.${step}`)}
        </h2>
        <FormError message={error} />

        {step === 'company' ? (
          <Tabs value={form.source} onValueChange={(v) => chooseSource(v as Source)}>
            <TabsList aria-label={t('merchant.apply.source.label')}>
              <TabsTrigger value="register">
                <Search aria-hidden className="size-4" />
                {t('merchant.apply.source.register')}
              </TabsTrigger>
              <TabsTrigger value="manual">
                <PencilLine aria-hidden className="size-4" />
                {t('merchant.apply.source.manual')}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="register" className="flex flex-col gap-5">
              <p className="text-body text-ink-700">{t('merchant.apply.source.registerHint')}</p>
              <div className="flex items-end gap-2">
                {cvrField}
                <Button type="button" variant="outline" loading={busy} onClick={() => void lookup()} className={errors.cvr ? 'mb-7' : undefined}>
                  {t('merchant.apply.lookup')}
                </Button>
              </div>
              {form.company ? (
                <div role="status" className="flex items-start gap-3 rounded-md bg-success-tint p-3 text-ink-900">
                  <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-ink" />
                  <div>
                    <p className="font-semibold">{form.company.name}</p>
                    <p className="text-body text-ink-800">
                      {form.company.address.street}, {form.company.address.postcode} {form.company.address.city}
                    </p>
                    <p className="text-caption text-ink-600">
                      {t('merchant.apply.fromCvr')}
                      {form.company.companyType ? ` · ${form.company.companyType}` : ''}
                    </p>
                  </div>
                </div>
              ) : null}
            </TabsContent>
            <TabsContent value="manual" className="flex flex-col gap-5">
              {registerDown ? (
                <Alert tone="warning" title={t('merchant.apply.manualTitle')}>
                  {t('merchant.apply.manualBody')}
                </Alert>
              ) : (
                <p className="text-body text-ink-700">{t('merchant.apply.source.manualHint')}</p>
              )}
              {cvrField}
              <Field label={t('merchant.apply.legalName')} required error={errors.legalName}>
                <Input value={form.legalName} maxLength={200} autoComplete="organization" onChange={(e) => set('legalName', e.target.value)} />
              </Field>
              <Field label={t('merchant.apply.street')} required error={errors.street}>
                <Input value={form.street} maxLength={200} autoComplete="street-address" onChange={(e) => set('street', e.target.value)} />
              </Field>
              <div className="grid grid-cols-[8rem_1fr] gap-3">
                <Field label={t('merchant.apply.postcode')} required error={errors.postcode}>
                  <Input
                    inputMode="numeric"
                    autoComplete="postal-code"
                    maxLength={4}
                    value={form.postcode}
                    onChange={(e) => set('postcode', e.target.value.replace(/\D/g, ''))}
                  />
                </Field>
                <Field label={t('merchant.apply.city')} required error={errors.city}>
                  <Input value={form.city} maxLength={100} autoComplete="address-level2" onChange={(e) => set('city', e.target.value)} />
                </Field>
              </div>
            </TabsContent>
          </Tabs>
        ) : null}

        {step === 'contact' ? (
          <>
            <Field label={t('merchant.apply.phone')} required error={errors.phone} hint={t('merchant.apply.phoneHint')}>
              <Input type="tel" autoComplete="tel" value={form.phone} maxLength={24} onChange={(e) => set('phone', e.target.value)} />
            </Field>
            <Field label={t('merchant.apply.email')} error={errors.email} hint={t('merchant.apply.emailHint')}>
              <Input type="email" autoComplete="email" value={form.email} maxLength={254} onChange={(e) => set('email', e.target.value)} />
            </Field>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 font-semibold text-ink-900">
                {t('merchant.apply.bank')} <span className="font-normal text-ink-500">({t('common.optional')})</span>
              </legend>
              <p className="text-caption text-ink-600">{t('merchant.apply.bankHint')}</p>
              <div className="grid grid-cols-[8rem_1fr] gap-3">
                <Field label={t('merchant.apply.regNo')} error={errors.regNo}>
                  <Input inputMode="numeric" maxLength={4} value={form.regNo} onChange={(e) => set('regNo', e.target.value.replace(/\D/g, ''))} />
                </Field>
                <Field label={t('merchant.apply.accountNo')} error={errors.accountNo}>
                  <Input inputMode="numeric" maxLength={10} value={form.accountNo} onChange={(e) => set('accountNo', e.target.value.replace(/\D/g, ''))} />
                </Field>
              </div>
            </fieldset>
          </>
        ) : null}

        {step === 'pos' ? (
          <>
            <p className="text-body text-ink-800">{t('merchant.apply.posIntro')}</p>
            <Field label={t('merchant.apply.serial')} required error={errors.serial} hint={t('merchant.apply.serialHint')}>
              <Input autoComplete="off" value={form.serial} maxLength={40} onChange={(e) => set('serial', e.target.value.toUpperCase())} />
            </Field>
            <Field label={t('merchant.apply.invoice')} required error={errors.invoice}>
              <Input autoComplete="off" value={form.invoice} maxLength={60} onChange={(e) => set('invoice', e.target.value)} />
            </Field>
          </>
        ) : null}

        {step === 'terms' ? (
          <>
            <div className="max-h-64 overflow-y-auto rounded-md border border-border-subtle bg-surface-sunken p-4 text-body text-ink-800">
              <p className="font-semibold text-ink-900">{t('merchant.apply.termsHeading', { version: MERCHANT_TERMS_VERSION })}</p>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
                <li>{t('merchant.apply.termsZero')}</li>
                <li>{t('merchant.apply.termsPayments')}</li>
                <li>{t('merchant.apply.termsTerminal', { days: POS_GRACE_DAYS })}</li>
                <li>{t('merchant.apply.termsData')}</li>
              </ul>
              <p className="mt-3">
                <Link href={href('/terms')} className="font-semibold text-brand-800 underline-offset-4 hover:underline" target="_blank">
                  {t('merchant.apply.termsRead')}
                </Link>
              </p>
            </div>
            <div>
              <Checkbox
                checked={form.terms}
                onCheckedChange={(v) => set('terms', v === true)}
                label={t('merchant.apply.termsAccept', { version: MERCHANT_TERMS_VERSION })}
              />
              {errors.terms ? <p className="mt-1 text-caption font-semibold text-danger-ink">{errors.terms}</p> : null}
            </div>
          </>
        ) : null}

        {step === 'send' ? <Summary form={form} /> : null}

        <div className="flex justify-between gap-3 border-t border-border-subtle pt-4">
          <Button type="button" variant="outline" disabled={index === 0} onClick={() => setStep(STEPS[index - 1]!)}>
            {t('common.back')}
          </Button>
          <Button type="submit" loading={step === 'send' && busy}>
            {step === 'send' ? t('merchant.apply.send') : t('common.next')}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Summary({ form }: { form: Form }) {
  const t = useT();
  const company = form.source === 'register' ? form.company : null;
  const rows: [string, string][] = [
    [t('merchant.apply.cvr'), form.cvr],
    [t('merchant.apply.legalName'), company?.name ?? form.legalName],
    [
      t('merchant.apply.street'),
      company ? `${company.address.street}, ${company.address.postcode} ${company.address.city}` : `${form.street}, ${form.postcode} ${form.city}`,
    ],
    [t('merchant.apply.phone'), form.phone],
    [t('merchant.apply.email'), form.email || '—'],
    [t('merchant.apply.bank'), form.regNo ? `${form.regNo} ••••${form.accountNo.slice(-4)}` : '—'],
    [t('merchant.apply.serial'), form.serial],
    [t('merchant.apply.invoice'), form.invoice],
    [t('merchant.apply.terms'), MERCHANT_TERMS_VERSION],
  ];
  return (
    <>
      <dl className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-4 gap-y-2 text-body">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-600">{k}</dt>
            <dd className="font-semibold break-words text-ink-900">{v}</dd>
          </div>
        ))}
      </dl>
      <Alert tone="info">
        {t('merchant.apply.review')}
        {company ? null : ` ${t('merchant.apply.cvrManual')}`}
      </Alert>
    </>
  );
}

// ---- Status --------------------------------------------------------------------------------------

function Status({ app, session, onApplyAgain }: { app: MyApplication; session: Session; onApplyAgain: () => void }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { application: a, merchant: m } = app;
  const restaurants = session.memberships.find((x) => x.merchantId === m.id)?.restaurants ?? [];
  const steps = [
    { label: t('merchant.apply.timeline.sent'), at: a.submittedAt, done: true },
    { label: t('merchant.apply.timeline.review'), at: null, done: a.status !== 'pending', current: a.status === 'pending' },
    {
      label: a.status === 'rejected' ? t('merchant.apply.timeline.rejected') : t('merchant.apply.timeline.approved'),
      at: a.reviewedAt,
      done: a.status !== 'pending',
    },
  ];
  return (
    <div className="flex w-full max-w-2xl flex-col gap-6">
      <div className={cn(card, 'flex flex-col gap-5')}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Building2 aria-hidden className="mt-1 size-6 text-ink-600" />
            <div>
              <h1 className="text-h2 font-bold text-ink-900">{t('merchant.apply.statusTitle')}</h1>
              <p className="text-body text-ink-700">
                {m.name} · CVR {m.cvr}
              </p>
            </div>
          </div>
          <StatusChip domain="application" value={a.status} />
        </div>
        <ol className="flex flex-col gap-3">
          {steps.map((s) => (
            <li key={s.label} className="flex items-center gap-3">
              <span
                className={cn(
                  'flex size-7 items-center justify-center rounded-full border',
                  s.done
                    ? 'border-success-ink bg-success-tint text-success-ink'
                    : s.current
                      ? 'border-brand-600 bg-brand-50 text-brand-800'
                      : 'border-border-subtle text-ink-500',
                )}
              >
                {s.done ? <Check aria-hidden className="size-4" /> : <Clock aria-hidden className="size-4" />}
              </span>
              <span className={cn('text-body', s.done || s.current ? 'font-semibold text-ink-900' : 'text-ink-600')}>{s.label}</span>
              {s.at ? <span className="tnum text-caption text-ink-600">{formatDate(s.at, locale)}</span> : null}
            </li>
          ))}
        </ol>
        {a.status === 'pending' ? <Alert tone="info">{t('merchant.apply.pendingBody')}</Alert> : null}
        {a.status === 'rejected' ? (
          <Alert
            tone="danger"
            title={t('merchant.apply.rejectedTitle')}
            action={
              <Button size="sm" variant="outline" onClick={onApplyAgain}>
                {t('merchant.apply.applyAgain')}
              </Button>
            }
          >
            {a.rejectionReason ?? t('merchant.apply.rejectedBody')}
          </Alert>
        ) : null}
        {app.warnings.includes('POS_NOT_FOUND') ? <Alert tone="warning">{t('merchant.apply.posNotFound')}</Alert> : null}
        {!m.cvrVerified ? <p className="text-caption text-ink-600">{t('merchant.apply.cvrManual')}</p> : null}
        <section aria-labelledby="pos-title" className="flex flex-col gap-2">
          <h2 id="pos-title" className="font-semibold text-ink-900">
            {t('merchant.apply.terminals')}
          </h2>
          <ul className="flex flex-col gap-2">
            {app.posDevices.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 rounded-md border border-border-subtle px-3 py-2">
                <span className="tnum text-body text-ink-900">{d.serialNo}</span>
                <StatusChip domain="posDevice" value={d.status} size="sm" />
              </li>
            ))}
          </ul>
        </section>
      </div>
      {m.status === 'verified' ? (
        restaurants.length ? (
          <div className={cn(card, 'flex flex-col gap-3')}>
            <h2 className="text-h3 font-bold text-ink-900">{t('merchant.apply.yourRestaurants')}</h2>
            <ul className="flex flex-col gap-2">
              {restaurants.map((r) => (
                <li key={r.id}>
                  <Link href={href(`/merchant/onboarding/${r.id}`)} className="font-semibold text-brand-800 underline-offset-4 hover:underline">
                    {r.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <CreateRestaurant />
        )
      ) : null}
    </div>
  );
}

/** First restaurant of an approved merchant (also used from M20 for more). */
export function CreateRestaurant({ className }: { className?: string }) {
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (name.trim().length < 2) return setError(t('merchant.apply.errors.restaurantName'));
    setBusy(true);
    setError(null);
    try {
      const r = await createRestaurant(name.trim());
      // The merchant area checks access against both: refresh them before opening the new restaurant.
      await Promise.all([queryClient.invalidateQueries({ queryKey: SESSION_KEY }), queryClient.invalidateQueries({ queryKey: MERCHANT_ME_KEY })]);
      toast.success({ title: t('merchant.apply.restaurantCreated', { name: r.name }) });
      router.push(href(`/merchant/onboarding/${r.id}`));
    } catch (e) {
      setError(merchantErrorMessage(t, e, APPLY_ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      noValidate
      className={cn(card, 'flex flex-col gap-4', className)}
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      <div className="flex items-start gap-3">
        <Store aria-hidden className="mt-1 size-6 text-ink-600" />
        <div>
          <h2 className="text-h3 font-bold text-ink-900">{t('merchant.apply.createTitle')}</h2>
          <p className="text-body text-ink-700">{t('merchant.apply.createBody')}</p>
        </div>
      </div>
      <FormError message={error} />
      <Field label={t('merchant.apply.restaurantName')} required>
        <Input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Button type="submit" loading={busy} className="self-start">
        {t('merchant.apply.create')}
      </Button>
    </form>
  );
}
