'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, ImagePlus, Lock, MapPin, Star, Trash2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { AddressSearch } from '@/components/customer/address-search';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import type { Schemas } from '@/lib/api/client';
import { ApiImage } from '@/lib/customer/api-image';
import { cn } from '@/lib/cn';
import { formatRating } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { uploadErrorCode, uploadImage } from '@/lib/merchant/media';
import { useMerchantRestaurant } from '@/lib/merchant/orders';
import { MAX_CUISINES, useCuisines, useRestaurantActions, type MerchantRestaurant, type RestaurantPatch } from '@/lib/merchant/restaurant';
import { translateDynamic, type MessageKey } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { SettingsTabs } from './settings-nav';

type Image = Schemas['Image'];
interface Address {
  street: string;
  postcode: string;
  city: string;
}
interface ProfileForm {
  name: string;
  descriptionDa: string;
  descriptionEn: string;
  phone: string;
  cuisines: string[];
  address: Address | null;
  location: { lat: number; lng: number } | null;
  logo: { mediaId: string | null; image: Image | null };
  cover: { mediaId: string | null; image: Image | null };
}

const ERRORS: Partial<Record<string, MessageKey>> = {
  PIN_TOO_FAR: 'merchant.profile.errors.PIN_TOO_FAR',
  ADDRESS_REQUIRED: 'merchant.profile.errors.ADDRESS_REQUIRED',
  RESTAURANT_SUSPENDED: 'merchant.profile.errors.RESTAURANT_SUSPENDED',
  MEDIA_NOT_READY: 'merchant.item.errors.MEDIA_NOT_READY',
};

function initialForm(r: MerchantRestaurant): ProfileForm {
  return {
    name: r.name,
    descriptionDa: r.descriptionDa ?? '',
    descriptionEn: r.descriptionEn ?? '',
    phone: r.phone ?? '',
    cuisines: r.cuisines.map((c) => c.code),
    address: r.address ?? null,
    location: r.location ?? null,
    logo: { mediaId: null, image: (r.logo as Image | null) ?? null },
    cover: { mediaId: null, image: (r.cover as Image | null) ?? null },
  };
}

/** Comparable: the image's own data is not saved, only whether it changed. */
const comparable = (f: ProfileForm) => JSON.stringify({ ...f, logo: [f.logo.mediaId, !!f.logo.image], cover: [f.cover.mediaId, !!f.cover.image] });

/** M03 — what customers see on the restaurant page: name, cuisines, description, logo, cover, phone and address. */
export function RestaurantProfile() {
  const t = useT();
  const { rid } = useMerchant();
  const restaurant = useMerchantRestaurant(rid);
  return (
    <div className="flex flex-col gap-6 pb-24">
      <PageHeader className="mb-0" title={t('nav.settings')} />
      <SettingsTabs />
      {restaurant.isPending ? (
        <Skeleton className="h-[32rem] rounded-lg" />
      ) : restaurant.isError ? (
        <ErrorState error={restaurant.error} onRetry={() => restaurant.refetch()} variant="page" />
      ) : (
        <ProfileEditor key={restaurant.dataUpdatedAt} restaurant={restaurant.data} />
      )}
    </div>
  );
}

function ProfileEditor({ restaurant }: { restaurant: MerchantRestaurant }) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid, can } = useMerchant();
  const actions = useRestaurantActions(rid);
  const cuisines = useCuisines();
  const initial = useMemo(() => initialForm(restaurant), [restaurant]);
  const [form, setForm] = useState<ProfileForm>(initial);
  const [errors, setErrors] = useState<Partial<Record<'name' | 'phone' | 'cuisines', string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editAddress, setEditAddress] = useState(false);
  const dirty = comparable(form) !== comparable(initial);
  const live = restaurant.status !== 'draft';
  const canUpload = can('media.upload');

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function validate() {
    const errs: typeof errors = {};
    const name = form.name.trim();
    if (name.length < 2 || name.length > 100) errs.name = t('merchant.profile.nameInvalid');
    if (form.phone.trim() && !/^\+?[\d\s-]{6,24}$/.test(form.phone.trim())) errs.phone = t('merchant.profile.phoneInvalid');
    if (form.cuisines.length === 0) errs.cuisines = t('merchant.profile.cuisinesRequired');
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function save() {
    if (!validate()) return;
    setBusy(true);
    setError(null);
    const body: RestaurantPatch = {};
    const text = (v: string) => v.trim() || null;
    if (form.name.trim() !== restaurant.name) body.name = form.name.trim();
    if (text(form.descriptionDa) !== restaurant.descriptionDa) body.descriptionDa = text(form.descriptionDa);
    if (text(form.descriptionEn) !== restaurant.descriptionEn) body.descriptionEn = text(form.descriptionEn);
    const phone = form.phone.replace(/[\s-]/g, '') || null;
    if (phone !== restaurant.phone) body.phone = phone;
    if (JSON.stringify(form.cuisines) !== JSON.stringify(initial.cuisines)) body.cuisines = form.cuisines;
    if (JSON.stringify(form.address) !== JSON.stringify(initial.address)) body.address = form.address;
    if (JSON.stringify(form.location) !== JSON.stringify(initial.location)) body.location = form.location;
    if (form.logo.mediaId) body.logoMediaId = form.logo.mediaId;
    else if (!form.logo.image && initial.logo.image) body.logoMediaId = null;
    if (form.cover.mediaId) body.coverMediaId = form.cover.mediaId;
    else if (!form.cover.image && initial.cover.image) body.coverMediaId = null;
    try {
      if (Object.keys(body).length) await actions.update(body);
      toast.success({ title: t('merchant.profile.saved') });
    } catch (err) {
      setError(merchantErrorMessage(t, err, ERRORS));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  const cuisineNames = form.cuisines.map((code) => {
    const c = cuisines.data?.find((x) => x.code === code) ?? restaurant.cuisines.find((x) => x.code === code);
    return c ? (locale === 'en' ? c.nameEn : c.nameDa) : code;
  });

  return (
    <>
      <FormError message={error} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <form
          className="flex flex-col gap-6"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <section aria-labelledby="profile-basics" className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="profile-basics" className="text-h3 font-bold text-ink-900">
                {t('merchant.settings.profile')}
              </h2>
              {live ? (
                <Link
                  href={href(`/r/${restaurant.slug}`)}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 text-body font-semibold text-brand-700 underline-offset-2 hover:underline"
                >
                  {t('merchant.profile.viewAsCustomer')}
                  <ExternalLink aria-hidden className="size-4" />
                  <span className="sr-only">{t('common.opensInNewTab')}</span>
                </Link>
              ) : null}
            </div>
            <Field label={t('merchant.profile.name')} required error={errors.name}>
              <Input value={form.name} maxLength={100} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            </Field>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-body font-semibold text-ink-900">
                {t('merchant.profile.cuisines')} <span className="font-normal text-ink-600">({t('merchant.profile.cuisinesHint', { max: MAX_CUISINES })})</span>
              </legend>
              {errors.cuisines ? <p className="text-caption font-semibold text-danger-ink">{errors.cuisines}</p> : null}
              <div className="flex flex-wrap gap-2">
                {(cuisines.data ?? restaurant.cuisines).map((c) => {
                  const on = form.cuisines.includes(c.code);
                  const full = !on && form.cuisines.length >= MAX_CUISINES;
                  return (
                    <button
                      key={c.code}
                      type="button"
                      aria-pressed={on}
                      disabled={full}
                      onClick={() =>
                        setForm((f) => ({ ...f, cuisines: f.cuisines.includes(c.code) ? f.cuisines.filter((x) => x !== c.code) : [...f.cuisines, c.code] }))
                      }
                      className={cn(
                        'min-h-9 rounded-full border px-3 text-caption font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50',
                        on ? 'border-ink-900 bg-ink-900 text-white' : 'border-border-strong text-ink-800 hover:border-ink-600',
                      )}
                    >
                      {locale === 'en' ? c.nameEn : c.nameDa}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid gap-4 md:grid-cols-2">
              <Field label={t('merchant.item.descriptionDa')} optionalText={t('common.optional')}>
                <Textarea value={form.descriptionDa} maxLength={1000} rows={4} onChange={(e) => setForm((f) => ({ ...f, descriptionDa: e.target.value }))} />
              </Field>
              <Field label={t('merchant.item.descriptionEn')} optionalText={t('common.optional')}>
                <Textarea value={form.descriptionEn} maxLength={1000} rows={4} onChange={(e) => setForm((f) => ({ ...f, descriptionEn: e.target.value }))} />
              </Field>
            </div>
            <Field
              label={t('merchant.profile.phone')}
              optionalText={t('common.optional')}
              hint={t('merchant.profile.phoneHint')}
              error={errors.phone}
              className="max-w-72"
            >
              <Input
                type="tel"
                autoComplete="tel"
                value={form.phone}
                placeholder="+45 33 12 34 56"
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </Field>
          </section>

          <section aria-labelledby="profile-images" className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
            <h2 id="profile-images" className="text-h3 font-bold text-ink-900">
              {t('merchant.profile.images')}
            </h2>
            <div className="grid gap-4 md:grid-cols-[12rem_minmax(0,1fr)]">
              <ImageSlot
                id="logo-image"
                purpose="logo"
                label={t('merchant.profile.logo')}
                hint={t('merchant.profile.logoHint')}
                value={form.logo.image}
                square
                disabled={!canUpload}
                onChange={(v) => setForm((f) => ({ ...f, logo: v }))}
              />
              <ImageSlot
                id="cover-image"
                purpose="cover"
                label={t('merchant.profile.cover')}
                hint={t('merchant.profile.coverHint')}
                value={form.cover.image}
                disabled={!canUpload}
                onChange={(v) => setForm((f) => ({ ...f, cover: v }))}
              />
            </div>
          </section>

          <section aria-labelledby="profile-address" className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
            <h2 id="profile-address" className="text-h3 font-bold text-ink-900">
              {t('merchant.profile.address')}
            </h2>
            {form.address ? (
              <p className="flex items-start gap-2 text-body text-ink-900">
                <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-ink-600" />
                <span>
                  {form.address.street}, {form.address.postcode} {form.address.city}
                  {form.location ? (
                    <span className="block text-caption text-ink-600 tnum">
                      {t('merchant.profile.pin', { lat: form.location.lat.toFixed(5), lng: form.location.lng.toFixed(5) })}
                    </span>
                  ) : null}
                </span>
              </p>
            ) : (
              <p className="text-body text-ink-600">{t('merchant.profile.noAddress')}</p>
            )}
            {live ? <Alert tone="info">{t('merchant.profile.addressLiveNote')}</Alert> : null}
            {editAddress ? (
              <div className="flex flex-col gap-2">
                <AddressSearch
                  size="md"
                  autoFocus
                  onSelect={(a) => {
                    setForm((f) => ({
                      ...f,
                      address: { street: a.text.split(',')[0]!.trim(), postcode: a.postcode, city: a.city },
                      location: { lat: a.lat, lng: a.lng },
                    }));
                    setEditAddress(false);
                  }}
                />
                <Button variant="link" className="self-start" onClick={() => setEditAddress(false)}>
                  {t('common.cancel')}
                </Button>
              </div>
            ) : (
              <Button variant="outline" className="self-start" onClick={() => setEditAddress(true)}>
                {form.address ? t('merchant.profile.changeAddress') : t('merchant.profile.addAddress')}
              </Button>
            )}
            <p className="flex items-center gap-1.5 text-caption text-ink-600">
              <Lock aria-hidden className="size-4" />
              {live ? t('merchant.profile.slugLocked', { slug: restaurant.slug }) : t('merchant.profile.slugDraft', { slug: restaurant.slug })}
            </p>
          </section>
        </form>

        <aside aria-label={t('merchant.item.preview')} className="flex flex-col gap-3 xl:sticky xl:top-24 xl:self-start">
          <p className="text-caption font-semibold tracking-wide text-ink-600 uppercase">{t('merchant.item.preview')}</p>
          <div className="overflow-hidden rounded-lg border border-border-subtle bg-surface shadow-e1">
            <div className="relative aspect-[16/9] bg-surface-sunken">
              {form.cover.image ? <ApiImage image={form.cover.image} size="card" alt="" className="size-full object-cover" /> : null}
              {form.logo.image ? (
                <ApiImage
                  image={form.logo.image}
                  size="thumb"
                  alt=""
                  className="absolute -bottom-6 left-4 size-14 rounded-lg border-2 border-surface bg-surface object-cover shadow-e1"
                />
              ) : null}
            </div>
            <div className="flex flex-col gap-1 px-4 pt-8 pb-4">
              <p className="text-body-lg font-bold text-ink-900">{form.name.trim() || restaurant.name}</p>
              <p className="text-caption text-ink-600">{cuisineNames.join(' · ')}</p>
              {restaurant.rating?.count ? (
                <p className="flex items-center gap-1 text-caption text-ink-800">
                  <Star aria-hidden className="size-4 fill-current text-warning" />
                  {formatRating(restaurant.rating.average, locale)} ({restaurant.rating.count})
                </p>
              ) : null}
              {(locale === 'en' ? form.descriptionEn || form.descriptionDa : form.descriptionDa) ? (
                <p className="line-clamp-3 text-caption text-ink-600">{locale === 'en' ? form.descriptionEn || form.descriptionDa : form.descriptionDa}</p>
              ) : null}
            </div>
          </div>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center gap-2 border-t border-border-subtle bg-surface/95 px-4 py-3 shadow-e3 backdrop-blur md:left-20 xl:left-66">
        <span className="ml-auto text-caption text-ink-600">{dirty ? t('merchant.item.unsaved') : ''}</span>
        {dirty ? (
          <Button
            variant="outline"
            onClick={() => {
              setForm(initial);
              setErrors({});
              setError(null);
            }}
          >
            {t('merchant.groups.discard')}
          </Button>
        ) : null}
        <Button loading={busy} disabled={!dirty} onClick={save}>
          {t('common.save')}
        </Button>
      </div>
    </>
  );
}

function ImageSlot({
  id,
  purpose,
  label,
  hint,
  value,
  square,
  disabled,
  onChange,
}: {
  id: string;
  purpose: 'logo' | 'cover';
  label: string;
  hint: string;
  value: Image | null;
  square?: boolean;
  disabled?: boolean;
  onChange: (v: { mediaId: string | null; image: Image | null }) => void;
}) {
  const t = useT();
  const { rid } = useMerchant();
  const ref = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<'uploading' | 'processing' | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      const media = await uploadImage(rid, purpose, file, setStage);
      onChange({ mediaId: media.id, image: media.variants });
    } catch (err) {
      toast.error({ title: translateDynamic(t, `merchant.upload.${uploadErrorCode(err)}`, t('merchant.upload.UPLOAD_FAILED')) });
    } finally {
      setStage(null);
      if (ref.current) ref.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-body font-semibold text-ink-900">{label}</p>
      <div
        className={cn(
          'overflow-hidden rounded-lg border border-border-subtle bg-surface-sunken',
          square ? 'aspect-square w-40' : 'aspect-[16/9] w-full max-w-md',
        )}
      >
        {value ? (
          <ApiImage image={value} size="card" alt="" className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-ink-500">
            <ImagePlus aria-hidden className="size-8" />
          </div>
        )}
      </div>
      <input
        ref={ref}
        id={id}
        type="file"
        tabIndex={-1}
        aria-label={label}
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="sr-only"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled} loading={!!stage} onClick={() => ref.current?.click()}>
          {stage ? t(`merchant.upload.stage.${stage}`) : value ? t('merchant.profile.changeImage') : t('merchant.profile.addImage')}
        </Button>
        {value && !stage ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            className="text-danger-ink"
            onClick={() => onChange({ mediaId: null, image: null })}
          >
            <Trash2 aria-hidden />
            {t('merchant.profile.removeImage')}
          </Button>
        ) : null}
      </div>
      <p className="text-caption text-ink-600">{hint}</p>
    </div>
  );
}
