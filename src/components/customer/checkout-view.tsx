'use client';

import { localizePath } from '@/i18n/config';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { prepareAttempt, readAttempt, recoverAttempt, clearAttempt, type Attempt } from '@/lib/customer/checkout-attempt';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Gift, Lock, MapPin, ShoppingBag } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, Input, NativeSelect, RequiredMark, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { FullPageLoading } from '@/components/auth/require-session';
import { FormError } from '@/components/auth/form-error';
import type { Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { useSession, useSetSession } from '@/lib/auth/session';
import { CART_KEY, sameAddress, useCart, useSetCartAddress, useSetPrefs, useSyncCartAddress, type CartGroup } from '@/lib/customer/cart';
import { guestPhone, placeCheckout, useQuote, useSlots, type PaymentMethod, type PlaceBody, type QuoteBody, type QuoteGroup } from '@/lib/customer/checkout';
import { ONLINE_METHODS, alignOnlineMethod, effectiveMethod } from '@/lib/customer/payment';
import { customerErrorMessage } from '@/lib/customer/errors';
import { comboPartsText } from '@/lib/customer/combo';
import { groupOf, useSetGroupStatus } from '@/lib/customer/group-order';
import { nameOf } from '@/lib/customer/localized';
import { beforeTotalOre } from '@/lib/customer/offers';
import { rewardText, useRewards } from '@/lib/customer/rewards';
import { useHydrated } from '@/lib/use-hydrated';
import { useLocationState } from '@/lib/customer/location';
import { usePlatformStatus } from '@/lib/customer/platform';
import { cn } from '@/lib/cn';
import { formatDateTime, formatEtaRange, formatMoney } from '@/lib/format';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { AddressPill } from './address-pill';
import { OfferSaving } from './cart-rail';
import { useIssueText } from './cart-view';
import { BeforePrice, OfferBadge } from './offer';
import { PhoneVerify } from './phone-verify';

interface GroupChoice {
  paymentMethod?: PaymentMethod;
  /** The applied code (sent to quote and checkout). */
  coupon?: string;
  note?: string;
  /** "Schedule" (true) or "as soon as possible" (false) was chosen; unset = what the cart says. */
  scheduling?: boolean;
}

/** Something the customer still has to do before ordering, and the element to go to. */
interface Missing {
  id: string;
  text: string;
}

const isScheduling = (group: CartGroup, choice?: GroupChoice) => choice?.scheduling ?? !!group.scheduledFor;

/** Scrolls to a part of the form and focuses its first control. */
function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  const control = el.matches('input, select, button') ? el : el.querySelector<HTMLElement>('input:not(:disabled), select, button');
  control?.focus({ preventScroll: true });
}

const COUPON_CODES = [
  'COUPON_NOT_FOUND',
  'COUPON_INACTIVE',
  'COUPON_EXPIRED',
  'COUPON_NOT_STARTED',
  'COUPON_MIN_ORDER_NOT_MET',
  'COUPON_USAGE_LIMIT_REACHED',
  'COUPON_CUSTOMER_LIMIT_REACHED',
  'COUPON_NOT_ELIGIBLE',
  'COUPON_FULFILMENT_NOT_ALLOWED',
  'COUPON_NOT_FOR_OFFERS',
] as const;

const PLACE_ERRORS: Partial<Record<string, MessageKey>> = {
  PRICE_CHANGED: 'customer.checkout.priceChanged',
  COD_LIMIT_REACHED: 'customer.checkout.codLimit',
  CUSTOMER_BLOCKED: 'customer.checkout.blocked',
  PHONE_NOT_VERIFIED: 'customer.checkout.phoneNotVerified',
  CONTACT_REQUIRED: 'customer.checkout.contactRequired',
  CHECKOUT_INVALID: 'customer.checkout.invalid',
  CART_EMPTY: 'customer.checkout.emptyTitle',
  ONLINE_PAYMENT_UNAVAILABLE: 'customer.checkout.onlineUnavailable',
  PAYMENT_PROVIDER_ERROR: 'customer.checkout.providerDown',
  MAINTENANCE: 'customer.maintenance.checkout',
  AGE_CONFIRMATION_REQUIRED: 'customer.age.required',
};

/** Keep the idempotency key for these: the same attempt may still go through. */
const RETRY_SAME_KEY = new Set(['SERVICE_UNAVAILABLE', 'IDEMPOTENCY_IN_PROGRESS']);

function useCouponText() {
  const t = useT();
  const locale = useLocale();
  return (code: string, minSubtotalOre?: number) => {
    const known = COUPON_CODES.find((c) => c === code);
    if (!known) return t('auth.errors.generic');
    return t(`customer.checkout.coupons.${known}`, { amount: formatMoney(minSubtotalOre ?? 0, locale) });
  };
}

function Section({ title, children, id, required }: { title: string; children: ReactNode; id: string; required?: boolean }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <h2 id={id} className="text-h3 font-bold text-ink-900">
        {title}
        {required ? <RequiredMark /> : null}
      </h2>
      {children}
    </section>
  );
}

/** C08 — contact, address, time, payment, coupon and note per restaurant; place all at once. */
export function CheckoutView() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const router = useRouter();
  const queryClient = useQueryClient();
  const cart = useCart();
  const hydrated = useHydrated();
  const session = useSession();
  const setSession = useSetSession();
  const location = useLocationState();
  const addressSave = useSyncCartAddress(cart.data, location?.address);
  const couponText = useCouponText();
  const issueText = useIssueText();
  const platform = usePlatformStatus();

  const [name, setName] = useState<string | null>(null);
  const [nameLeft, setNameLeft] = useState(false);
  /** The order button was pressed while something was missing: show it at the fields too. */
  const [tried, setTried] = useState(false);
  const [guestVerified, setGuestVerified] = useState<string | null>(() => guestPhone.get());
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [userPhoneEditing, setUserPhoneEditing] = useState(false);
  const [choices, setChoices] = useState<Record<string, GroupChoice>>({});
  const [placing, setPlacing] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const attempt = useRef<Attempt | null>(null);
  const locked = useRef(false);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let cancelled = false;
    const previous = readAttempt();
    attempt.current = previous;
    async function restore() {
      if (previous) {
        const id = await recoverAttempt(previous.key).catch(() => null);
        if (cancelled) return;
        if (id) {
          clearAttempt(previous.key);
          void queryClient.invalidateQueries({ queryKey: CART_KEY });
          router.replace(localizePath(locale, '/orders/' + id));
          return;
        }
      }
      if (!cancelled) setChecking(false);
    }
    void restore();
    return () => {
      cancelled = true;
    };
  }, [router, locale, queryClient]);

  const groups = cart.data?.groups ?? [];
  const quoteBody: QuoteBody | null = cart.data
    ? {
        groups: groups.map((g) => ({
          restaurantId: g.restaurant.id,
          fulfilment: g.fulfilment,
          scheduledFor: g.scheduledFor,
          couponCode: choices[g.restaurant.id]?.coupon,
        })),
      }
    : null;
  const a = cart.data?.address;
  const cartKey = groups.flatMap((g) => g.lines.map((l) => `${l.id}:${l.lineTotalOre}`)).join();
  const quote = useQuote(quoteBody, a ? `${a.darId}|${a.floor ?? ''}|${a.door ?? ''}` : null, cartKey);

  if (done) return <FullPageLoading />;
  if (checking || cart.isPending || session.isPending || !hydrated) return <CheckoutSkeleton />;
  if (cart.isError) return <ErrorState variant="page" error={cart.error} onRetry={() => cart.refetch()} />;
  if (!groups.length) {
    return (
      <EmptyState
        variant="page"
        icon={<ShoppingBag />}
        title={t('customer.checkout.emptyTitle')}
        body={t('customer.cart.emptyBody')}
        action={
          <Button asChild>
            <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
          </Button>
        }
      />
    );
  }

  const user = session.data?.user.kind === 'person' ? session.data.user : null;
  const defaultName = user ? [user.firstName, user.lastName].filter(Boolean).join(' ') : '';
  const contactName = (name ?? defaultName).trim();
  const verifiedPhone = user ? (user.phoneVerified && !userPhoneEditing ? user.phone : null) : guestVerified;
  const quoteGroups = quote.data?.groups ?? [];
  const quoteFor = (id: string) => quoteGroups.find((q) => q.restaurant.id === id);
  const methodFor = (id: string): PaymentMethod | undefined => effectiveMethod(choices[id]?.paymentMethod, quoteFor(id)?.paymentMethods ?? []);
  const update = (id: string, patch: GroupChoice) =>
    setChoices((prev) => {
      const next = { ...prev, [id]: { ...prev[id], ...patch } };
      if (!patch.paymentMethod) return next;
      // One online method per checkout: other online groups follow (lib/customer/payment.ts).
      const methods = alignOnlineMethod(
        Object.fromEntries(quoteGroups.map((q) => [q.restaurant.id, prev[q.restaurant.id]?.paymentMethod])),
        Object.fromEntries(quoteGroups.map((q) => [q.restaurant.id, q.paymentMethods])),
        id,
        patch.paymentMethod,
      );
      for (const [other, method] of Object.entries(methods)) if (other !== id && method) next[other] = { ...next[other], paymentMethod: method };
      return next;
    });
  const hasDelivery = groups.some((g) => g.fulfilment === 'delivery');
  const maintenance = !!platform.data?.maintenance;
  const charges = quoteGroups.filter((q) => ONLINE_METHODS.has(methodFor(q.restaurant.id) ?? '')).length;
  const addressMissing = hasDelivery && (!a || addressSave.isError);
  // F37: the strictest age limit of everything in the cart.
  const minAge = Math.max(0, ...quoteGroups.map((q) => q.minAge ?? 0));
  const missing: Missing[] = [];
  if (!contactName) missing.push({ id: 'checkout-name', text: t('customer.checkout.contactRequired') });
  if (!verifiedPhone) missing.push({ id: 'checkout-phone', text: t('customer.checkout.phoneNotVerified') });
  if (addressMissing) missing.push({ id: 'checkout-address', text: t('customer.checkout.addressRequired') });
  for (const g of groups) {
    const prefix = groups.length > 1 ? `${g.restaurant.name}: ` : '';
    if (isScheduling(g, choices[g.restaurant.id]) && !g.scheduledFor)
      missing.push({ id: `time-${g.restaurant.id}`, text: prefix + t('customer.checkout.slotRequired') });
    for (const issue of (quoteFor(g.restaurant.id)?.issues ?? []) as CartGroup['issues'])
      if (issue.blocking && !(addressMissing && issue.code === 'ADDRESS_REQUIRED'))
        missing.push({ id: `checkout-group-${g.restaurant.id}`, text: prefix + issueText(issue) });
  }
  if (minAge && !ageConfirmed) missing.push({ id: 'checkout-age', text: t('customer.age.required') });
  // The answers above are settled: nothing is being saved or priced right now.
  const settled =
    !!quote.data &&
    !quote.isFetching &&
    !(hasDelivery && addressSave.isPending) &&
    groups.every((g) => isScheduling(g, choices[g.restaurant.id]) || !g.scheduledFor);
  const canPress = settled && !placing && !maintenance;
  const ready = canPress && !missing.length && !!quote.data?.orderable;

  async function place() {
    setFormError(null);
    if (missing.length) {
      setTried(true);
      goTo(missing[0]!.id);
      return;
    }
    if (!quote.data || !verifiedPhone) return;
    const body: PlaceBody = {
      contact: { name: contactName },
      locale,
      ...(minAge ? { ageConfirmed } : {}),
      groups: quote.data.groups.map((q) => {
        const id = q.restaurant.id;
        const group = groups.find((g) => g.restaurant.id === id)!;
        return {
          restaurantId: id,
          fulfilment: group.fulfilment,
          scheduledFor: group.scheduledFor,
          couponCode: q.coupon ? q.coupon.code : undefined,
          paymentMethod: methodFor(id)!,
          note: (choices[id]?.note ?? group.note ?? '').trim() || null,
          expectedTotalOre: q.totalOre,
        };
      }),
    };
    if (locked.current || !ready) return;
    locked.current = true;
    setPlacing(true);
    try {
      const prev = attempt.current;
      if (prev) {
        const existing = await recoverAttempt(prev.key);
        if (existing) {
          clearAttempt(prev.key);
          setDone(true);
          void queryClient.invalidateQueries({ queryKey: CART_KEY });
          router.replace(href('/orders/' + existing));
          return;
        }
      }
      const current = await prepareAttempt([user?.id ?? verifiedPhone, body, groups.map((g) => g.lines.map(({ id, qty }) => [id, qty])), a], prev);
      attempt.current = current;
      const result = await placeCheckout(body, current.key);
      clearAttempt(current.key);
      attempt.current = null;
      setDone(true);
      void queryClient.invalidateQueries({ queryKey: CART_KEY });
      if (result.paymentSession?.url) window.location.assign(result.paymentSession.url);
      else router.push(href(`/orders/${result.id}`));
    } catch (err) {
      const pending = attempt.current;
      if (pending && (!isApiError(err) || err.status >= 500 || RETRY_SAME_KEY.has(err.code))) {
        const id = await recoverAttempt(pending.key).catch(() => null);
        if (id) {
          clearAttempt(pending.key);
          setDone(true);
          void queryClient.invalidateQueries({ queryKey: CART_KEY });
          router.replace(href('/orders/' + id));
          return;
        }
        setFormError(t('common.recoveryHint'));
        setPlacing(false);
        locked.current = false;
        return;
      }
      if (pending) clearAttempt(pending.key);
      attempt.current = null;
      locked.current = false;
      setPlacing(false);
      if (isApiError(err)) {
        if (err.status === 401 && !user) {
          guestPhone.clear();
          setGuestVerified(null);
          return setFormError(t('customer.checkout.guestExpired'));
        }
        if (err.code === 'PRICE_CHANGED' || err.code === 'CHECKOUT_INVALID') {
          void quote.refetch();
          void cart.refetch();
        }
        if (err.code.startsWith('COUPON_')) {
          const extra = err.problem as unknown as { minSubtotalOre?: number };
          return setFormError(couponText(err.code, extra.minSubtotalOre));
        }
      }
      setFormError(customerErrorMessage(t, err, PLACE_ERRORS));
    }
  }

  const placeLabel = groups.length > 1 ? t('customer.checkout.placeMany', { count: groups.length }) : t('customer.checkout.placeOne');

  return (
    <div className="flex flex-col gap-6 pb-28 lg:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={href('/cart')} className="inline-flex items-center gap-1 text-caption font-semibold text-brand-800 hover:underline">
            <ArrowLeft aria-hidden className="size-4" />
            {t('customer.checkout.back')}
          </Link>
          <h1 className="text-h1 font-bold text-ink-900">{t('customer.checkout.title')}</h1>
        </div>
        <p className="inline-flex items-center gap-1.5 text-caption text-ink-600">
          <Lock aria-hidden className="size-4" />
          {t('customer.checkout.secure')}
        </p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
        <div className="flex flex-col gap-4">
          <p className="text-caption text-ink-700">
            <span aria-hidden className="font-semibold text-danger">
              *{' '}
            </span>
            {t('customer.checkout.requiredNote')}
          </p>
          <Section id="contact-title" title={t('customer.checkout.contact')}>
            {!user ? (
              <p className="text-body text-ink-800">
                {t('customer.checkout.guest')} {t('customer.checkout.signInHint')}{' '}
                <Link href={href(`/login?next=${encodeURIComponent('/checkout')}`)} className="font-semibold text-brand-800 hover:underline">
                  {t('customer.checkout.signIn')}
                </Link>
              </p>
            ) : null}
            <Field
              id="checkout-name"
              label={t('customer.checkout.name')}
              required
              error={(tried || nameLeft) && !contactName ? t('customer.checkout.contactRequired') : undefined}
              className="max-w-md"
            >
              <Input
                autoComplete="name"
                value={name ?? defaultName}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => setNameLeft(true)}
              />
            </Field>
            <div id="checkout-phone">
              <PhoneVerify
                required
                requiredError={tried ? t('customer.checkout.phoneNotVerified') : undefined}
                purpose={user ? 'verify_phone' : 'guest_checkout'}
                initialPhone={user?.phone}
                verifiedPhone={verifiedPhone}
                onChange={() => (user ? setUserPhoneEditing(true) : (guestPhone.clear(), setGuestVerified(null)))}
                onVerified={(result, phone) => {
                  if ('user' in result) {
                    setSession(result as Schemas['Session']);
                    setUserPhoneEditing(false);
                  } else {
                    guestPhone.set(phone);
                    setGuestVerified(phone);
                  }
                }}
              />
            </div>
          </Section>

          {hasDelivery ? <AddressSection key={location?.address?.providerId} setAddress={addressSave} showMissing={tried} /> : null}

          {groups.map((group) => (
            <GroupSection
              key={group.restaurant.id}
              group={group}
              quote={quoteFor(group.restaurant.id)}
              choice={choices[group.restaurant.id] ?? {}}
              method={methodFor(group.restaurant.id)}
              showMissing={tried}
              onChoice={(patch) => update(group.restaurant.id, patch)}
              signedIn={!!user}
            />
          ))}

          {minAge ? (
            <Section id="age-title" title={t('customer.age.title')} required>
              <div id="checkout-age">
                <Checkbox
                  checked={ageConfirmed}
                  aria-invalid={(tried && !ageConfirmed) || undefined}
                  onCheckedChange={(value) => setAgeConfirmed(value === true)}
                  label={t('customer.age.confirm', { age: minAge })}
                  description={t('customer.age.confirmHint')}
                />
                {tried && !ageConfirmed ? <p className="mt-2 text-caption text-danger-ink">{t('customer.age.required')}</p> : null}
              </div>
            </Section>
          ) : null}
        </div>

        <aside
          aria-labelledby="summary-title"
          className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1 lg:sticky lg:top-20"
        >
          <h2 id="summary-title" className="text-h3 font-bold text-ink-900">
            {t('customer.checkout.summary')}
          </h2>
          {quote.isPending ? (
            <Skeleton className="h-40" />
          ) : quote.isError ? (
            <ErrorState error={quote.error} onRetry={() => quote.refetch()} />
          ) : (
            <div aria-busy={quote.isFetching} className={cn('flex flex-col gap-4', quote.isFetching && 'opacity-60')}>
              {charges > 1 ? <Alert tone="info">{t('common.separateCharges', { count: charges })}</Alert> : null}
              {quoteGroups.map((q) => (
                <QuoteSummary key={q.restaurant.id} quote={q} lines={groups.find((g) => g.restaurant.id === q.restaurant.id)?.lines ?? []} />
              ))}
              <p className="tnum flex justify-between border-t border-border-subtle pt-3 text-h3 font-bold text-ink-900">
                <span>{t('customer.checkout.grandTotal')}</span>
                <span>{formatMoney(quote.data.totalOre, locale)}</span>
              </p>
              <p className="text-caption text-ink-600">{t('customer.checkout.commissionHint')}</p>
            </div>
          )}
          {maintenance ? <Alert tone="warning">{t('customer.maintenance.checkout')}</Alert> : null}
          <FormError message={formError} />
          {settled && missing.length ? (
            <div id="checkout-missing" className="rounded-md border border-warning/40 bg-warning-tint p-3 text-caption text-ink-900">
              <p className="font-semibold">{t('customer.checkout.missingTitle')}</p>
              <ul className="mt-1 flex flex-col">
                {missing.map((m) => (
                  <li key={m.id + m.text}>
                    <button
                      type="button"
                      onClick={() => {
                        setTried(true);
                        goTo(m.id);
                      }}
                      className="min-h-8 py-1 text-left underline underline-offset-2 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-brand-600"
                    >
                      {m.text}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border-subtle bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:static lg:border-0 lg:p-0">
            <Button size="xl" block loading={placing} disabled={!canPress} aria-describedby={missing.length ? 'checkout-missing' : undefined} onClick={place}>
              {placeLabel}
              {quote.data ? ` · ${formatMoney(quote.data.totalOre, locale)}` : ''}
            </Button>
          </div>
          <p className="text-caption text-ink-600">
            {t('customer.checkout.termsPrefix')}{' '}
            <Link href={href('/terms')} target="_blank" className="font-semibold text-brand-800 underline">
              {t('auth.register.terms')}
            </Link>{' '}
            {t('auth.register.and')}{' '}
            <Link href={href('/privacy')} target="_blank" className="font-semibold text-brand-800 underline">
              {t('auth.register.privacy')}
            </Link>
            .
          </p>
        </aside>
      </div>
    </div>
  );
}

function AddressSection({ setAddress, showMissing }: { setAddress: ReturnType<typeof useSetCartAddress>; showMissing: boolean }) {
  const t = useT();
  const cart = useCart();
  const location = useLocationState();
  const address = cart.data?.address;
  const [floor, setFloor] = useState<string | null>(null);
  const [door, setDoor] = useState<string | null>(null);
  const canEdit = !!location?.address && sameAddress(cart.data, location.address.text);

  function save() {
    if (!canEdit || !location?.address?.providerId) return;
    const nextFloor = (floor ?? address?.floor ?? '').trim() || null;
    const nextDoor = (door ?? address?.door ?? '').trim() || null;
    if (nextFloor === (address?.floor ?? null) && nextDoor === (address?.door ?? null)) return;
    setAddress.mutate({ providerId: location.address.providerId, floor: nextFloor, door: nextDoor });
  }

  return (
    <Section id="address-title" title={t('customer.checkout.address')} required>
      <div id="checkout-address" className="flex flex-wrap items-center gap-3">
        <MapPin aria-hidden className="size-5 text-brand-700" />
        <p className={cn('min-w-48 flex-1 text-body', !address && showMissing ? 'text-danger-ink' : 'text-ink-900')}>
          {address ? `${address.street} ${address.houseNo}, ${address.postcode} ${address.city}` : t('customer.checkout.chooseAddress')}
        </p>
        <AddressPill exact />
      </div>
      {setAddress.isError ? (
        <Alert
          tone="warning"
          action={
            setAddress.variables !== undefined ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (setAddress.variables !== undefined) setAddress.mutate(setAddress.variables);
                }}
              >
                {t('common.retry')}
              </Button>
            ) : undefined
          }
        >
          {t('common.addressRetry')}
        </Alert>
      ) : null}
      {address ? (
        <div className="flex flex-col gap-1.5">
          <div className="grid max-w-md grid-cols-2 gap-3">
            <Field label={t('customer.address.floor')} optionalText={t('common.optional')}>
              <Input
                autoComplete="address-line2"
                maxLength={10}
                value={floor ?? address.floor ?? ''}
                disabled={!canEdit}
                onChange={(e) => setFloor(e.target.value)}
                onBlur={save}
              />
            </Field>
            <Field label={t('customer.address.door')} optionalText={t('common.optional')}>
              <Input
                autoComplete="address-line3"
                maxLength={10}
                value={door ?? address.door ?? ''}
                disabled={!canEdit}
                onChange={(e) => setDoor(e.target.value)}
                onBlur={save}
              />
            </Field>
          </div>
          <p className="text-caption text-ink-600">{t('customer.checkout.floorDoorHint')}</p>
        </div>
      ) : null}
    </Section>
  );
}

function GroupSection({
  group,
  quote,
  choice,
  method,
  showMissing,
  onChoice,
  signedIn,
}: {
  group: CartGroup;
  quote: QuoteGroup | undefined;
  choice: GroupChoice;
  method: PaymentMethod | undefined;
  showMissing: boolean;
  onChoice: (patch: GroupChoice) => void;
  signedIn: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const prefs = useSetPrefs();
  const issueText = useIssueText();
  const couponText = useCouponText();
  const id = group.restaurant.id;
  const name = group.restaurant.name ?? '';
  const scheduling = isScheduling(group, choice);
  const setScheduling = (value: boolean) => onChoice({ scheduling: value });
  const slotMissing = scheduling && !group.scheduledFor;
  const slots = useSlots(id, group.fulfilment, scheduling);
  const rewards = useRewards(signedIn).data?.rewards.filter((r) => r.restaurant.id === id) ?? [];
  const sharing = groupOf(useCart().data, id);
  const lockGroup = useSetGroupStatus();
  const [couponInput, setCouponInput] = useState('');
  const [prefsError, setPrefsError] = useState<string | null>(null);

  function setPrefs(patch: { fulfilment?: 'delivery' | 'pickup'; scheduledFor?: string | null }) {
    setPrefsError(null);
    prefs.mutate(
      { restaurantId: id, fulfilment: patch.fulfilment ?? group.fulfilment, scheduledFor: patch.scheduledFor ?? null, note: group.note },
      {
        onError: (err) => {
          setPrefsError(customerErrorMessage(t, err));
          onChoice({ scheduling: undefined }); // back to what the cart still says
        },
      },
    );
  }

  // Changed prices are reported to the cart only (lib/customer/cart.ts keeps them).
  const isNotice = (i: CartGroup['issues'][number]) => i.code === 'PRICE_CHANGED';
  const issues = [...group.issues.filter(isNotice), ...((quote?.issues ?? group.issues) as CartGroup['issues']).filter((i) => !isNotice(i))];
  const methodHint = (m: PaymentMethod) =>
    m === 'pay_on_delivery'
      ? t('customer.checkout.payOnDeliveryHint')
      : m === 'pay_at_pickup'
        ? t('customer.checkout.payAtPickupHint')
        : t('customer.checkout.onlineHint');

  return (
    <Section id={`group-${id}-title`} title={name}>
      {issues.length ? (
        <ul id={`checkout-group-${id}`} className="flex flex-col gap-1">
          {issues.map((issue, i) => (
            <li key={`${issue.code}-${i}`} className={cn('flex items-start gap-2 text-caption', issue.blocking ? 'text-danger-ink' : 'text-warning-ink')}>
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
              {issueText(issue)}
            </li>
          ))}
        </ul>
      ) : null}
      <FormError message={prefsError} />
      {sharing?.status === 'open' ? (
        <Alert
          tone="warning"
          action={
            <Button size="sm" variant="outline" loading={lockGroup.isPending} onClick={() => lockGroup.mutate({ restaurantId: id, status: 'locked' })}>
              {t('customer.group.lock')}
            </Button>
          }
        >
          {t('customer.group.checkoutOpen')}
        </Alert>
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-body font-semibold text-ink-900">
          {t('customer.mode.label')}
          <RequiredMark />
        </legend>
        <div className="flex flex-wrap gap-2">
          {(['delivery', 'pickup'] as const).map((value) => (
            <label key={value} className={choiceClass(group.fulfilment === value)}>
              <input
                type="radio"
                name={`fulfilment-${id}`}
                className="size-5 shrink-0 accent-brand-700"
                checked={group.fulfilment === value}
                disabled={prefs.isPending}
                onChange={() => {
                  setScheduling(false);
                  setPrefs({ fulfilment: value, scheduledFor: null });
                }}
              />
              {t(`customer.mode.${value}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset id={`time-${id}`} className="flex flex-col gap-2">
        <legend className="mb-2 text-body font-semibold text-ink-900">
          {t('customer.checkout.time')}
          <RequiredMark />
        </legend>
        <div className="flex flex-wrap gap-2">
          <label className={choiceClass(!scheduling)}>
            <input
              type="radio"
              name={`time-${id}`}
              className="size-5 shrink-0 accent-brand-700"
              checked={!scheduling}
              onChange={() => {
                setScheduling(false);
                if (group.scheduledFor) setPrefs({ scheduledFor: null });
              }}
            />
            {quote?.etaMin != null && quote.etaMax != null
              ? t('customer.checkout.asapEta', { range: formatEtaRange(quote.etaMin, quote.etaMax) })
              : t('customer.checkout.asap')}
          </label>
          <label className={choiceClass(scheduling)}>
            <input type="radio" name={`time-${id}`} className="size-5 shrink-0 accent-brand-700" checked={scheduling} onChange={() => setScheduling(true)} />
            {t('customer.checkout.scheduled')}
          </label>
        </div>
        {scheduling ? (
          slots.isPending ? (
            <Skeleton className="h-10 max-w-xs" />
          ) : slots.isError ? (
            <ErrorState error={slots.error} onRetry={() => slots.refetch()} />
          ) : slots.data.length === 0 ? (
            <p className="text-caption text-ink-600">{t('customer.checkout.noSlots')}</p>
          ) : (
            <Field
              label={t('customer.checkout.chooseSlot')}
              required
              error={slotMissing && showMissing ? t('customer.checkout.slotRequired') : undefined}
              className="max-w-xs"
            >
              <NativeSelect
                value={group.scheduledFor ?? ''}
                disabled={prefs.isPending}
                onChange={(e) => e.target.value && setPrefs({ scheduledFor: e.target.value })}
              >
                <option value="">—</option>
                {slots.data.map((slot) => (
                  <option key={slot} value={slot}>
                    {formatDateTime(slot, locale)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-body font-semibold text-ink-900">
          {t('customer.checkout.payment')}
          <RequiredMark />
        </legend>
        {quote ? (
          quote.paymentMethods.map((m) => (
            <label key={m} className={cn(choiceClass(method === m), 'w-full')}>
              <input
                type="radio"
                name={`payment-${id}`}
                className="size-5 shrink-0 accent-brand-700"
                checked={method === m}
                onChange={() => onChoice({ paymentMethod: m })}
              />
              <span className="flex flex-col">
                <span>{t(`method.${m}`)}</span>
                <span className="text-caption font-normal text-ink-600">{methodHint(m)}</span>
              </span>
            </label>
          ))
        ) : (
          <Skeleton className="h-14" />
        )}
      </fieldset>

      <div className="flex flex-col gap-2">
        <span className="text-body font-semibold text-ink-900">
          {t('customer.checkout.coupon')} <span className="text-caption font-normal text-ink-500">({t('common.optional')})</span>
        </span>
        {choice.coupon && !quote?.couponError ? (
          <p className="flex flex-wrap items-center gap-3 text-body text-success-ink">
            {quote?.coupon
              ? t('customer.checkout.couponApplied', { code: quote.coupon.code, amount: formatMoney(quote.coupon.discountOre, locale) })
              : choice.coupon}
            <Button variant="link" onClick={() => onChoice({ coupon: undefined })}>
              {t('customer.checkout.removeCoupon')}
            </Button>
          </p>
        ) : (
          <form
            className="flex max-w-md gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const code = couponInput.trim().toUpperCase();
              if (code) onChoice({ coupon: code });
            }}
          >
            <Input
              aria-label={t('customer.checkout.coupon')}
              value={couponInput}
              autoCapitalize="characters"
              placeholder={t('customer.checkout.couponPlaceholder')}
              onChange={(e) => setCouponInput(e.target.value)}
              aria-invalid={!!quote?.couponError || undefined}
            />
            <Button type="submit" variant="outline" className="h-11">
              {t('customer.checkout.apply')}
            </Button>
          </form>
        )}
        {rewards.length && (!choice.coupon || quote?.couponError) ? (
          <ul className="flex flex-wrap gap-2">
            {rewards.map((r) => (
              <li key={r.id}>
                <Button size="sm" variant="secondary" onClick={() => onChoice({ coupon: r.code })}>
                  <Gift aria-hidden />
                  {t('customer.rewards.use', { reward: rewardText(t, locale, r) })}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {quote?.coupon?.offersExcluded ? <p className="text-caption text-ink-600">{t('customer.checkout.couponNotOffers')}</p> : null}
        {choice.coupon && quote?.couponError ? (
          <p role="alert" className="text-caption text-danger-ink">
            {couponText(quote.couponError.code, quote.couponError.minSubtotalOre)}
          </p>
        ) : null}
      </div>

      <Field label={t('customer.checkout.note')} optionalText={t('common.optional')}>
        <Textarea
          rows={2}
          maxLength={500}
          placeholder={t('customer.checkout.notePlaceholder')}
          value={choice.note ?? group.note ?? ''}
          onChange={(e) => onChoice({ note: e.target.value })}
        />
      </Field>
    </Section>
  );
}

function choiceClass(active: boolean) {
  return cn(
    'flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-4 py-2 text-body font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 has-[:disabled]:cursor-not-allowed',
    active ? 'border-brand-700 bg-brand-50 text-ink-900' : 'border-border-subtle text-ink-800 hover:bg-surface-sunken',
  );
}

function QuoteSummary({ quote: q, lines }: { quote: QuoteGroup; lines: CartGroup['lines'] }) {
  const t = useT();
  const locale = useLocale();
  const vat = q.vatBreakdown.reduce((sum, v) => sum + v.vatOre, 0);
  const row = (label: string, ore: number, negative = false) => (
    <div className="flex justify-between">
      <dt>{label}</dt>
      <dd>
        {negative ? '−' : ''}
        {formatMoney(ore, locale)}
      </dd>
    </div>
  );
  return (
    <div className="flex flex-col gap-1">
      <p className="font-semibold text-ink-900">{q.restaurant.name}</p>
      <ul className="mb-1 flex flex-col gap-1.5 text-caption text-ink-900">
        {lines.map((line) => {
          const details = [
            line.variant ? nameOf(locale, line.variant) : null,
            ...line.options.map((o) => nameOf(locale, o)),
            comboPartsText(locale, line.combo),
          ].filter(Boolean);
          const before = beforeTotalOre(line);
          return (
            <li key={line.id} className="tnum flex justify-between gap-3">
              <span className="min-w-0">
                {line.qty} × {nameOf(locale, line)}
                {line.forName ? <span className="block font-semibold text-brand-800">{t('customer.group.for', { name: line.forName })}</span> : null}
                {details.length ? <span className="block text-ink-600">{details.join(', ')}</span> : null}
                {line.offer ? <OfferBadge offer={line.offer} className="mt-0.5 flex w-fit" /> : null}
              </span>
              <span className="shrink-0 text-right">
                {formatMoney(line.lineTotalOre, locale)}
                {before ? <BeforePrice ore={before} className="block" /> : null}
              </span>
            </li>
          );
        })}
      </ul>
      <dl className="tnum flex flex-col gap-1 text-caption text-ink-800">
        {row(t('customer.cart.subtotal'), q.itemsSubtotalOre)}
        {q.fulfilment === 'delivery' ? row(t('customer.cart.deliveryFee'), q.deliveryFeeOre) : null}
        {q.serviceFeeOre ? row(t('customer.checkout.serviceFee'), q.serviceFeeOre) : null}
        {q.discountOre ? row(t('customer.checkout.discount'), q.discountOre, true) : null}
        <div className="flex justify-between font-semibold text-ink-900">
          <dt>{t('customer.checkout.restaurantTotal', { name: q.restaurant.name ?? '' })}</dt>
          <dd>{formatMoney(q.totalOre, locale)}</dd>
        </div>
      </dl>
      <OfferSaving lines={lines} />
      {vat ? <p className="text-caption text-ink-600">{t('customer.checkout.vat', { amount: formatMoney(vat, locale) })}</p> : null}
    </div>
  );
}

function CheckoutSkeleton() {
  return (
    <div aria-busy className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-40 rounded-lg" />
        <Skeleton className="h-64 rounded-lg" />
      </div>
      <Skeleton className="h-72 rounded-lg" />
    </div>
  );
}
