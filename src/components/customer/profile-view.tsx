'use client';

import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { CheckCircle2, Store } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { LanguageSwitch } from '@/components/shell/language-switch';
import { api } from '@/lib/api/client';
import { SESSION_KEY, useSession, useSetSession, workplaces } from '@/lib/auth/session';
import { logoutAll } from '@/lib/customer/account';
import { customerErrorMessage } from '@/lib/customer/errors';
import { formatPhone } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';
import { useAccount } from './account-area';
import { PhoneVerify } from './phone-verify';

function Row({ label, children, action }: { label: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-1 border-b border-border-subtle py-4 last:border-0">
      <dt className="w-40 shrink-0 text-body font-semibold text-ink-900">{label}</dt>
      <dd className="min-w-0 flex-1 text-body text-ink-800">{children}</dd>
      {action ? <dd>{action}</dd> : null}
    </div>
  );
}

/**
 * C14 — profile. The API has no profile update yet, so name and email are shown read-only;
 * the phone is changed with an SMS code, the password through the reset email.
 */
export function ProfileView() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const queryClient = useQueryClient();
  const setSession = useSetSession();
  const user = useAccount();
  const [editingPhone, setEditingPhone] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [busy, setBusy] = useState<'reset' | 'logout' | null>(null);
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ');

  async function sendReset() {
    if (!user.email) return;
    setBusy('reset');
    try {
      await api.POST('/api/v1/auth/password/forgot', { body: { email: user.email, locale } });
      setResetSent(true);
    } catch (err) {
      toast.error({ title: customerErrorMessage(t, err) });
    } finally {
      setBusy(null);
    }
  }

  async function signOutEverywhere() {
    setBusy('logout');
    try {
      await logoutAll();
    } catch {
      // Ending this session locally is still right.
    }
    queryClient.setQueryData(SESSION_KEY, null);
    queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
    router.replace(href('/login'));
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h1 font-bold text-ink-900">{t('customer.profile.title')}</h1>
      <Work />
      <section className="rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
        <div className="flex items-center gap-4 border-b border-border-subtle pb-4">
          <Avatar name={name || user.email || '?'} size="lg" />
          <p className="text-h3 font-bold text-ink-900">{name || user.email}</p>
        </div>
        <dl>
          <Row label={t('customer.profile.name')}>{name || '—'}</Row>
          <Row label={t('customer.profile.email')}>
            <span className="inline-flex flex-wrap items-center gap-2">
              {user.email ?? '—'}
              {user.email ? (
                user.emailVerified ? (
                  <span className="inline-flex items-center gap-1 text-caption font-semibold text-success-ink">
                    <CheckCircle2 aria-hidden className="size-4" />
                    {t('customer.profile.verified')}
                  </span>
                ) : (
                  <span className="text-caption font-semibold text-warning-ink">{t('customer.profile.unverified')}</span>
                )
              ) : null}
            </span>
          </Row>
          <Row label={t('customer.profile.phone')}>
            {editingPhone || !user.phone ? (
              <PhoneVerify
                purpose="verify_phone"
                initialPhone={user.phone}
                verifiedPhone={null}
                onChange={() => setEditingPhone(false)}
                onVerified={(result) => {
                  if ('user' in result) setSession(result);
                  setEditingPhone(false);
                  toast.success({ title: t('customer.profile.phoneSaved') });
                }}
              />
            ) : (
              <span className="inline-flex flex-wrap items-center gap-3">
                <span className="tnum">{formatPhone(user.phone)}</span>
                {user.phoneVerified ? (
                  <span className="inline-flex items-center gap-1 text-caption font-semibold text-success-ink">
                    <CheckCircle2 aria-hidden className="size-4" />
                    {t('customer.profile.verified')}
                  </span>
                ) : (
                  <span className="text-caption font-semibold text-warning-ink">{t('customer.profile.unverified')}</span>
                )}
                <Button variant="link" onClick={() => setEditingPhone(true)}>
                  {t('customer.profile.changePhone')}
                </Button>
              </span>
            )}
          </Row>
          <Row label={t('customer.profile.language')}>
            <LanguageSwitch />
          </Row>
          <Row label={t('customer.profile.password')}>
            <p>{t('customer.profile.passwordBody')}</p>
            {resetSent ? (
              <p role="status" className="mt-2 font-semibold text-success-ink">
                {t('customer.profile.resetSent')}
              </p>
            ) : (
              <Button className="mt-2" variant="outline" loading={busy === 'reset'} disabled={!user.email} onClick={sendReset}>
                {t('customer.profile.sendReset')}
              </Button>
            )}
          </Row>
          <Row label={t('customer.profile.sessions')}>
            <p>{t('customer.profile.sessionsBody')}</p>
            <Button className="mt-2" variant="outline" loading={busy === 'logout'} onClick={signOutEverywhere}>
              {t('customer.profile.logoutAll')}
            </Button>
          </Row>
        </dl>
        <p className="mt-2 text-caption text-ink-600">{t('customer.profile.readOnly')}</p>
      </section>
    </div>
  );
}

/** For staff and owners: which restaurant they work at and as what. Ordinary customers see nothing. */
function Work() {
  const t = useT();
  const href = useHref();
  const session = useSession();
  const places = session.data ? workplaces(session.data) : [];
  if (!places.length) return null;
  return (
    <section aria-labelledby="work-title" className="rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <h2 id="work-title" className="text-h3 font-bold text-ink-900">
        {t('customer.profile.work.title')}
      </h2>
      <p className="mt-1 text-body text-ink-600">{t('customer.profile.work.body')}</p>
      <ul className="mt-3 divide-y divide-border-subtle">
        {places.map((p) => (
          <li key={`${p.id}:${p.role}`} className="flex flex-wrap items-center gap-3 py-3">
            <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-100 text-brand-900">
              <Store className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold text-ink-900">{p.name}</p>
              <p className="text-caption text-ink-600">
                {t(`role.${p.role}`)} · {p.company}
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={href(p.href)}>
                {t('customer.profile.work.open')}
                <span className="sr-only">: {p.name}</span>
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
