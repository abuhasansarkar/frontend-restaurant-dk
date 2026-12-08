'use client';

import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, CircleSlash, MapPinned, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button, IconButton } from '@/components/ui/button';
import { Switch } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent, Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { AddressSearch } from '@/components/customer/address-search';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { cn } from '@/lib/cn';
import { formatMoney, formatNumber } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { kroner, parseKroner } from '@/lib/merchant/money';
import { useMerchantRestaurant } from '@/lib/merchant/orders';
import type { MerchantRestaurant } from '@/lib/merchant/restaurant';
import {
  parseArea,
  useDeliveryZones,
  useZoneActions,
  verticesText,
  zonePolygons,
  ZONE_LIMITS,
  type DeliveryZone,
  type ZoneCreateBody,
  type ZoneTestResult,
  type ZoneUpdateBody,
} from '@/lib/merchant/zones';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';
import { SettingsTabs } from './settings-nav';

const ERRORS: Partial<Record<string, MessageKey>> = {
  ZONE_GEOMETRY_INVALID: 'merchant.zones.errors.ZONE_GEOMETRY_INVALID',
  ZONE_TOO_LARGE: 'merchant.zones.errors.ZONE_TOO_LARGE',
  ZONE_TOO_FAR: 'merchant.zones.errors.ZONE_TOO_FAR',
  ZONE_LIMIT_REACHED: 'merchant.zones.errors.ZONE_LIMIT_REACHED',
  LOCATION_REQUIRED: 'merchant.zones.errors.LOCATION_REQUIRED',
  ZONE_KIND_MISMATCH: 'merchant.zones.kindFixed',
  NO_DELIVERY_ZONE_OR_PICKUP: 'merchant.zones.lastZone',
};

const card = 'flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';

/**
 * The last active zone of a live, delivery-only restaurant can't be switched off or deleted
 * (F10): the restaurant would have no way to take orders.
 */
function isLastActive(zone: DeliveryZone, zones: DeliveryZone[], restaurant: MerchantRestaurant) {
  if (restaurant.status === 'draft' || restaurant.pickupEnabled || !restaurant.deliveryEnabled || !zone.active) return false;
  return !zones.some((z) => z.active && z.id !== zone.id);
}

/** `/merchant/[rid]/settings/delivery-zones` (M05). */
export function DeliveryZones() {
  const t = useT();
  const { rid } = useMerchant();
  const restaurant = useMerchantRestaurant(rid);
  const zones = useDeliveryZones(rid);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('nav.settings')} />
      <SettingsTabs />
      {restaurant.isPending || zones.isPending ? (
        <Skeleton className="h-[28rem] rounded-lg" />
      ) : restaurant.isError || zones.isError ? (
        <ErrorState
          error={restaurant.error ?? zones.error}
          onRetry={() => {
            void restaurant.refetch();
            void zones.refetch();
          }}
          variant="page"
        />
      ) : (
        <ZonesBody restaurant={restaurant.data} zones={zones.data} />
      )}
    </div>
  );
}

function ZonesBody({ restaurant, zones }: { restaurant: MerchantRestaurant; zones: DeliveryZone[] }) {
  const t = useT();
  const href = useHref();
  const { rid, can } = useMerchant();
  const writable = can('zone.write');
  const [editing, setEditing] = useState<DeliveryZone | 'new' | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [tested, setTested] = useState<{ lat: number; lng: number } | null>(null);
  const full = zones.length >= ZONE_LIMITS.zones;
  const located = !!restaurant.location;
  const review = zones.filter((z) => z.needsReview);

  const addButton = writable ? (
    <Button onClick={() => setEditing('new')} disabled={full || !located}>
      <Plus aria-hidden className="size-4" />
      {t('merchant.zones.add')}
    </Button>
  ) : null;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-h2 font-bold text-ink-900">{t('merchant.zones.title')}</h2>
          <p className="text-body text-ink-600">{t('merchant.zones.intro')}</p>
        </div>
        {zones.length ? (
          <div className="flex flex-col items-end gap-1">
            {addButton}
            {writable && full ? <p className="text-caption text-ink-600">{t('merchant.zones.limitReached', { max: ZONE_LIMITS.zones })}</p> : null}
          </div>
        ) : null}
      </div>

      {!located ? (
        <Alert tone="warning" title={t('merchant.zones.needsAddress')}>
          <Link className="font-semibold text-brand-800 underline" href={href(`/merchant/${rid}/settings/profile`)}>
            {t('merchant.zones.profileLink')}
          </Link>
        </Alert>
      ) : null}
      {!restaurant.deliveryEnabled ? (
        <Alert tone="info" title={t('merchant.zones.deliveryOff')}>
          <Link className="font-semibold text-brand-800 underline" href={href(`/merchant/${rid}/settings/pickup`)}>
            {t('merchant.pickup.title')}
          </Link>
        </Alert>
      ) : null}
      {review.length ? (
        <Alert tone="warning" title={t('merchant.zones.needsReviewTitle', { count: review.length })}>
          {t('merchant.zones.needsReview')}
        </Alert>
      ) : null}

      {zones.length === 0 ? (
        <EmptyState
          icon={<MapPinned />}
          title={t('merchant.zones.emptyTitle')}
          body={t('merchant.zones.emptyBody')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {located ? addButton : null}
              <Button asChild variant="outline">
                <Link href={href(`/merchant/${rid}/settings/pickup`)}>{t('merchant.zones.pickupOnly')}</Link>
              </Button>
            </div>
          }
          className={card}
        />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <ZoneList zones={zones} restaurant={restaurant} onEdit={setEditing} onHighlight={setHighlight} />
          <div className="flex flex-col gap-6 lg:sticky lg:top-20">
            <ZoneSketch zones={zones} restaurant={restaurant} highlight={highlight} tested={tested} />
            <TestAddress restaurant={restaurant} onTested={setTested} />
          </div>
        </div>
      )}

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        {editing !== null ? (
          <ZoneEditor
            key={editing === 'new' ? 'new' : `${editing.id}:${editing.updatedAt}`}
            zone={editing === 'new' ? null : editing}
            zones={zones}
            restaurant={restaurant}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function zoneKind(t: ReturnType<typeof useT>, locale: ReturnType<typeof useLocale>, zone: DeliveryZone) {
  return zone.kind === 'radius'
    ? t('merchant.zones.radius', { km: formatNumber((zone.radiusM ?? 0) / 1000, locale) })
    : t('merchant.zones.polygon', { km2: formatNumber(zone.areaKm2, locale) });
}

function pricing(t: ReturnType<typeof useT>, locale: ReturnType<typeof useLocale>, z: Pick<DeliveryZone, 'deliveryFeeOre' | 'minOrderOre' | 'extraMinutes'>) {
  return [
    z.deliveryFeeOre ? t('merchant.zones.fee', { amount: formatMoney(z.deliveryFeeOre, locale) }) : t('merchant.zones.freeDelivery'),
    z.minOrderOre ? t('merchant.zones.minOrder', { amount: formatMoney(z.minOrderOre, locale) }) : t('merchant.zones.noMinOrder'),
    z.extraMinutes ? t('merchant.zones.extra', { minutes: z.extraMinutes }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function ZoneList({
  zones,
  restaurant,
  onEdit,
  onHighlight,
}: {
  zones: DeliveryZone[];
  restaurant: MerchantRestaurant;
  onEdit: (zone: DeliveryZone) => void;
  onHighlight: (id: string | null) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const actions = useZoneActions(rid);
  const [busy, setBusy] = useState<string | null>(null);
  const writable = can('zone.write');
  const togglable = can('zone.toggle');

  async function run(id: string, work: () => Promise<void>, done: string) {
    setBusy(id);
    try {
      await work();
      toast.success({ title: done });
    } catch (error) {
      toast.error({ title: merchantErrorMessage(t, error, ERRORS) });
    } finally {
      setBusy(null);
    }
  }

  function move(index: number, by: -1 | 1) {
    const next = [...zones];
    const [zone] = next.splice(index, 1);
    next.splice(index + by, 0, zone!);
    void run(zone!.id, () => actions.reorder(next), t('merchant.zones.moved'));
  }

  return (
    <section aria-labelledby="zone-list" className={card}>
      <h3 id="zone-list" className="text-h3 font-bold text-ink-900">
        {t('merchant.zones.listLabel')}
      </h3>
      <ol className="flex flex-col divide-y divide-border-subtle">
        {zones.map((z, i) => {
          const locked = isLastActive(z, zones, restaurant);
          return (
            <li
              key={z.id}
              className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
              onMouseEnter={() => onHighlight(z.id)}
              onMouseLeave={() => onHighlight(null)}
              onFocus={() => onHighlight(z.id)}
              onBlur={() => onHighlight(null)}
            >
              <div className="flex items-start gap-3">
                <span
                  aria-hidden
                  className={cn(
                    'tnum inline-flex size-8 shrink-0 items-center justify-center rounded-full text-body font-bold',
                    z.active ? 'bg-brand-50 text-brand-800' : 'bg-surface-sunken text-ink-600',
                  )}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink-900">
                    <span className="sr-only">{t('merchant.zones.priority', { n: i + 1 })}: </span>
                    {z.name}
                  </p>
                  <p className="text-caption text-ink-600">{zoneKind(t, locale, z)}</p>
                  <p className="tnum text-body text-ink-800">{pricing(t, locale, z)}</p>
                  {z.needsReview ? (
                    <p className="mt-1 flex items-center gap-1 text-caption font-semibold text-warning-ink">
                      <TriangleAlert aria-hidden className="size-4" />
                      {t('merchant.zones.needsReviewShort')}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {togglable ? (
                    <Switch
                      aria-label={t('merchant.zones.activeLabel', { name: z.name })}
                      checked={z.active}
                      disabled={busy !== null || locked}
                      onCheckedChange={(on) =>
                        run(z.id, () => actions.setActive(z.id, on), t(on ? 'merchant.zones.activated' : 'merchant.zones.deactivated', { name: z.name }))
                      }
                    />
                  ) : null}
                  <span className="text-caption text-ink-600">{t(z.active ? 'merchant.zones.active' : 'merchant.zones.inactive')}</span>
                </div>
              </div>
              {locked && togglable ? <p className="text-caption text-ink-600">{t('merchant.zones.lastZone')}</p> : null}
              {writable ? (
                <div className="flex items-center gap-1 pl-11">
                  <IconButton size="sm" label={t('merchant.zones.moveUp', { name: z.name })} disabled={i === 0 || busy !== null} onClick={() => move(i, -1)}>
                    <ArrowUp className="size-4" />
                  </IconButton>
                  <IconButton
                    size="sm"
                    label={t('merchant.zones.moveDown', { name: z.name })}
                    disabled={i === zones.length - 1 || busy !== null}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown className="size-4" />
                  </IconButton>
                  <Button size="sm" variant="ghost" className="ml-auto" onClick={() => onEdit(z)} aria-label={t('merchant.zones.editZone', { name: z.name })}>
                    <Pencil aria-hidden className="size-4" />
                    {t('common.edit')}
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ---------- Sketch ---------- */

const W = 400;
const H = 280;
const PAD = 16;
const KM_PER_DEG_LAT = 111.32;

/**
 * A plain outline of the zones around the pin, drawn without a map library. The zones are always
 * listed in text beside it; this only shows how they sit relative to each other.
 */
function ZoneSketch({
  zones,
  restaurant,
  highlight,
  tested,
}: {
  zones: DeliveryZone[];
  restaurant: MerchantRestaurant;
  highlight: string | null;
  tested: { lat: number; lng: number } | null;
}) {
  const t = useT();
  const locale = useLocale();
  const drawing = useMemo(() => {
    const pin = restaurant.location;
    const lat0 = pin?.lat ?? zonePolygons(zones[0]!)[0]![0]![0]![1]!;
    const kx = Math.cos((lat0 * Math.PI) / 180);
    const project = ([lng, lat]: number[]) => [lng! * kx, -lat!] as const;
    const shapes = zones.map((z) => ({
      zone: z,
      rings: zonePolygons(z)
        .flat()
        .map((ring) => ring.map(project)),
    }));
    const pts = shapes.flatMap((s) => s.rings.flat());
    if (pin) pts.push(project([pin.lng, pin.lat]));
    if (tested) pts.push(project([tested.lng, tested.lat]));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = Math.min((W - 2 * PAD) / (maxX - minX || 1e-6), (H - 2 * PAD) / (maxY - minY || 1e-6));
    const ox = (W - (maxX - minX) * scale) / 2;
    const oy = (H - (maxY - minY) * scale) / 2;
    const px = (p: readonly [number, number]) => [ox + (p[0] - minX) * scale, oy + (p[1] - minY) * scale] as const;
    const at = (point: { lat: number; lng: number }) => px(project([point.lng, point.lat]));
    const paths = shapes.map((s) => ({
      zone: s.zone,
      d: s.rings
        .map(
          (ring) =>
            ring
              .map(
                (p, i) =>
                  `${i ? 'L' : 'M'}${px(p)
                    .map((n) => n.toFixed(1))
                    .join(' ')}`,
              )
              .join('') + 'Z',
        )
        .join(''),
    }));
    // A round scale-bar length of at most a quarter of the width.
    const pxPerKm = scale / KM_PER_DEG_LAT;
    const barKm = [0.5, 1, 2, 5, 10, 20].filter((km) => km * pxPerKm <= W / 4).pop() ?? 0.5;
    return { paths, pin: pin ? at(pin) : null, test: tested ? at(tested) : null, bar: { km: barKm, px: barKm * pxPerKm } };
  }, [zones, restaurant.location, tested]);

  // Lowest priority first, so the zone that wins is drawn on top.
  const ordered = [...drawing.paths].reverse();
  return (
    <figure className={card}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full rounded-md bg-surface-sunken" role="img" aria-label={t('merchant.zones.sketch')}>
        {ordered.map(({ zone, d }) => (
          <path
            key={zone.id}
            d={d}
            fillRule="evenodd"
            strokeWidth={highlight === zone.id ? 3 : 1.5}
            strokeDasharray={zone.active ? undefined : '6 4'}
            className={cn('transition-[fill-opacity,stroke-width]', zone.active ? 'fill-brand-500 stroke-brand-700' : 'fill-transparent stroke-ink-500')}
            style={zone.active ? { fillOpacity: highlight === zone.id ? 0.35 : 0.15 } : undefined}
          />
        ))}
        {drawing.pin ? <circle cx={drawing.pin[0]} cy={drawing.pin[1]} r={6} className="fill-ink-900 stroke-white" strokeWidth={2} /> : null}
        {drawing.test ? <circle cx={drawing.test[0]} cy={drawing.test[1]} r={6} className="fill-info stroke-white" strokeWidth={2} /> : null}
        <g transform={`translate(${PAD} ${H - PAD})`}>
          <path d={`M0 -4V0H${drawing.bar.px.toFixed(1)}V-4`} className="fill-none stroke-ink-800" strokeWidth={1.5} />
          <text x={drawing.bar.px + 6} y={0} className="fill-ink-800 text-[11px]">
            {t('merchant.zones.scale', { km: formatNumber(drawing.bar.km, locale) })}
          </text>
        </g>
      </svg>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-600">
        <Legend swatch={<span className="size-3 rounded-full bg-ink-900" />}>{t('merchant.zones.legendRestaurant')}</Legend>
        <Legend swatch={<span className="size-3 rounded-sm border border-brand-700 bg-brand-500/20" />}>{t('merchant.zones.legendActive')}</Legend>
        <Legend swatch={<span className="size-3 rounded-sm border border-dashed border-ink-500" />}>{t('merchant.zones.legendInactive')}</Legend>
        {drawing.test ? <Legend swatch={<span className="size-3 rounded-full bg-info" />}>{t('merchant.zones.legendTested')}</Legend> : null}
      </figcaption>
    </figure>
  );
}

function Legend({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="inline-flex">
        {swatch}
      </span>
      {children}
    </span>
  );
}

/* ---------- Test an address ---------- */

function TestAddress({ restaurant, onTested }: { restaurant: MerchantRestaurant; onTested: (p: { lat: number; lng: number } | null) => void }) {
  const t = useT();
  const locale = useLocale();
  const { rid } = useMerchant();
  const actions = useZoneActions(rid);
  const [result, setResult] = useState<{ address: string; data: ZoneTestResult } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function test(address: { text: string; lat: number; lng: number }) {
    setBusy(true);
    setError(null);
    try {
      const data = await actions.testPoint({ lat: address.lat, lng: address.lng });
      setResult({ address: address.text, data });
      onTested({ lat: address.lat, lng: address.lng });
    } catch (e) {
      setResult(null);
      onTested(null);
      setError(merchantErrorMessage(t, e, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  const match = result?.data.match ?? null;
  const others = result ? result.data.covering.filter((z) => z.active && z.id !== match?.id) : [];
  const inactive = result ? result.data.covering.filter((z) => !z.active) : [];

  return (
    <section aria-labelledby="zone-test" className={card}>
      <div>
        <h3 id="zone-test" className="text-h3 font-bold text-ink-900">
          {t('merchant.zones.test')}
        </h3>
        <p className="text-body text-ink-600">{t('merchant.zones.testNote')}</p>
      </div>
      <AddressSearch size="md" onSelect={(a) => void test(a)} />
      <FormError message={error} />
      <div role="status" aria-live="polite" aria-busy={busy}>
        {result ? (
          <div className="flex flex-col gap-2 rounded-md bg-surface-sunken p-4 text-body">
            <p className="text-caption text-ink-600">{result.address}</p>
            {match ? (
              <>
                <p className="flex items-center gap-2 font-semibold text-ink-900">
                  <CheckCircle2 aria-hidden className="size-5 text-success" />
                  {t('merchant.zones.testMatch', { zone: match.name })}
                </p>
                <p className="tnum text-ink-800">{pricing(t, locale, match)}</p>
                {others.length ? (
                  <p className="text-ink-800">{t('merchant.zones.testOverlap', { others: others.map((z) => z.name).join(', '), zone: match.name })}</p>
                ) : null}
              </>
            ) : (
              <p className="flex items-center gap-2 font-semibold text-ink-900">
                <CircleSlash aria-hidden className="size-5 text-danger" />
                {t('merchant.zones.testNone')}
              </p>
            )}
            {inactive.length ? <p className="text-ink-800">{t('merchant.zones.testInactive', { zones: inactive.map((z) => z.name).join(', ') })}</p> : null}
            {match && !restaurant.deliveryEnabled ? <p className="font-semibold text-warning-ink">{t('merchant.zones.testDeliveryOff')}</p> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ---------- Editor ---------- */

interface ZoneForm {
  name: string;
  kind: DeliveryZone['kind'];
  radiusKm: string;
  area: string;
  fee: string;
  minOrder: string;
  extra: string;
  active: boolean;
}

type FieldErrors = Partial<Record<'name' | 'radiusKm' | 'area' | 'fee' | 'minOrder' | 'extra', string>>;

const km = (n: number) => String(n).replace('.', ',');

function initialForm(zone: DeliveryZone | null): ZoneForm {
  if (!zone) return { name: '', kind: 'radius', radiusKm: '3', area: '', fee: '0,00', minOrder: '0,00', extra: '0', active: true };
  return {
    name: zone.name,
    kind: zone.kind,
    radiusKm: km((zone.radiusM ?? 3000) / 1000),
    area: zone.kind === 'polygon' ? (verticesText(zone) ?? JSON.stringify(zone.geojson)) : '',
    fee: kroner(zone.deliveryFeeOre),
    minOrder: kroner(zone.minOrderOre),
    extra: String(zone.extraMinutes),
    active: zone.active,
  };
}

function ZoneEditor({
  zone,
  zones,
  restaurant,
  onDone,
}: {
  zone: DeliveryZone | null;
  zones: DeliveryZone[];
  restaurant: MerchantRestaurant;
  onDone: () => void;
}) {
  const t = useT();
  const { rid } = useMerchant();
  const actions = useZoneActions(rid);
  const [initial] = useState(() => initialForm(zone));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof ZoneForm>(key: K, value: ZoneForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const locked = zone ? isLastActive(zone, zones, restaurant) : false;
  const complex = zone?.kind === 'polygon' && verticesText(zone) === null;

  function validate() {
    const next: FieldErrors = {};
    const name = form.name.trim();
    if (!name) next.name = t('merchant.zones.errors.nameRequired');
    const radius = Number(form.radiusKm.replace(',', '.'));
    if (form.kind === 'radius' && !(radius >= ZONE_LIMITS.radiusKm.min && radius <= ZONE_LIMITS.radiusKm.max))
      next.radiusKm = t('merchant.zones.errors.radiusRange');
    const area = form.kind === 'polygon' ? parseArea(form.area) : null;
    if (area && !area.ok) next.area = t(`merchant.zones.errors.${area.error}`, { line: area.line ?? 0 });
    const fee = parseKroner(form.fee);
    if (fee === null || fee > ZONE_LIMITS.feeOre) next.fee = t('merchant.zones.errors.feeRange');
    const minOrder = parseKroner(form.minOrder);
    if (minOrder === null || minOrder > ZONE_LIMITS.minOrderOre) next.minOrder = t('merchant.zones.errors.minOrderRange');
    const extra = /^\d+$/.test(form.extra.trim()) ? Number(form.extra) : NaN;
    if (!(extra >= 0 && extra <= ZONE_LIMITS.extraMinutes)) next.extra = t('merchant.zones.errors.extraRange');
    setErrors(next);
    if (Object.keys(next).length) return null;
    return { name, radiusM: Math.round(radius * 1000), area, fee: fee!, minOrder: minOrder!, extra };
  }

  async function save() {
    const v = validate();
    if (!v) return;
    setBusy(true);
    setFormError(null);
    try {
      const pricingBody = { name: v.name, deliveryFeeOre: v.fee, minOrderOre: v.minOrder, extraMinutes: v.extra };
      if (!zone) {
        const body: ZoneCreateBody = v.area?.ok
          ? { kind: 'polygon', geojson: v.area.geojson, ...pricingBody, active: form.active }
          : { kind: 'radius', radiusM: v.radiusM, ...pricingBody, active: form.active };
        await actions.create(body);
        toast.success({ title: t('merchant.zones.created') });
      } else {
        const body: ZoneUpdateBody = {};
        if (v.name !== zone.name) body.name = v.name;
        if (v.fee !== zone.deliveryFeeOre) body.deliveryFeeOre = v.fee;
        if (v.minOrder !== zone.minOrderOre) body.minOrderOre = v.minOrder;
        if (v.extra !== zone.extraMinutes) body.extraMinutes = v.extra;
        if (zone.kind === 'radius' && v.radiusM !== zone.radiusM) body.radiusM = v.radiusM;
        // Saving an unchanged polygon clears the "restaurant moved" flag (the owner has checked it).
        if (zone.kind === 'polygon' && v.area?.ok && (form.area !== initial.area || zone.needsReview)) body.geojson = v.area.geojson;
        if (Object.keys(body).length) await actions.update(zone.id, body);
        toast.success({ title: t('merchant.zones.saved') });
      }
      onDone();
    } catch (error) {
      setFormError(merchantErrorMessage(t, error, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!zone) return;
    setBusy(true);
    try {
      await actions.remove(zone.id);
      toast.success({ title: t('merchant.zones.deleted') });
      setConfirmDelete(false);
      onDone();
    } catch (error) {
      setConfirmDelete(false);
      setFormError(merchantErrorMessage(t, error, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetContent
      title={zone ? t('merchant.zones.editTitle', { name: zone.name }) : t('merchant.zones.newTitle')}
      footer={
        <>
          {zone ? (
            <Button variant="ghost" className="text-danger-ink" disabled={busy || locked} onClick={() => setConfirmDelete(true)}>
              <Trash2 aria-hidden className="size-4" />
              {t('merchant.zones.delete')}
            </Button>
          ) : null}
          <Button className="ml-auto" loading={busy} onClick={() => void save()}>
            {zone ? t('merchant.zones.save') : t('merchant.zones.create')}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <FormError message={formError} />
        {zone?.needsReview ? <Alert tone="warning">{t('merchant.zones.needsReview')}</Alert> : null}
        <Field label={t('merchant.zones.name')} error={errors.name} required>
          <Input value={form.name} maxLength={60} placeholder={t('merchant.zones.namePlaceholder')} onChange={(e) => set('name', e.target.value)} />
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-body font-semibold text-ink-900">{t('merchant.zones.kind')}</legend>
          {zone ? (
            <p className="text-body text-ink-800">
              {t(zone.kind === 'radius' ? 'merchant.zones.kindRadius' : 'merchant.zones.kindPolygon')}
              <span className="block text-caption text-ink-600">{t('merchant.zones.kindFixed')}</span>
            </p>
          ) : (
            (['radius', 'polygon'] as const).map((kind) => (
              <label
                key={kind}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border-subtle px-3 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50"
              >
                <input
                  type="radio"
                  name="zone-kind"
                  value={kind}
                  checked={form.kind === kind}
                  onChange={() => set('kind', kind)}
                  className="size-4 accent-brand-700"
                />
                <span className="text-body text-ink-900">{t(kind === 'radius' ? 'merchant.zones.kindRadius' : 'merchant.zones.kindPolygon')}</span>
              </label>
            ))
          )}
        </fieldset>

        {form.kind === 'radius' ? (
          <Field label={t('merchant.zones.radiusKm')} hint={t('merchant.zones.radiusHint')} error={errors.radiusKm} required>
            <Input inputMode="decimal" className="w-32" value={form.radiusKm} onChange={(e) => set('radiusKm', e.target.value)} />
          </Field>
        ) : (
          <Field label={t('merchant.zones.area')} hint={complex ? t('merchant.zones.areaComplex') : t('merchant.zones.areaHint')} error={errors.area} required>
            <Textarea
              rows={8}
              spellCheck={false}
              className="font-mono text-caption"
              value={form.area}
              placeholder={'55.6812, 12.5512\n55.6890, 12.5801\n55.6702, 12.5935'}
              onChange={(e) => set('area', e.target.value)}
            />
          </Field>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('merchant.zones.feeLabel')} hint={t('merchant.zones.feeHint')} error={errors.fee} required>
            <Input inputMode="decimal" value={form.fee} onChange={(e) => set('fee', e.target.value)} trailing={<span className="text-body">kr.</span>} />
          </Field>
          <Field label={t('merchant.zones.minOrderLabel')} hint={t('merchant.zones.minOrderHint')} error={errors.minOrder} required>
            <Input
              inputMode="decimal"
              value={form.minOrder}
              onChange={(e) => set('minOrder', e.target.value)}
              trailing={<span className="text-body">kr.</span>}
            />
          </Field>
        </div>
        <Field label={t('merchant.zones.extraLabel')} hint={t('merchant.zones.extraHint')} error={errors.extra} required>
          <Input inputMode="numeric" className="w-32" value={form.extra} onChange={(e) => set('extra', e.target.value)} />
        </Field>
        {!zone ? <Switch label={t('merchant.zones.activeOnCreate')} checked={form.active} onCheckedChange={(on) => set('active', on)} /> : null}
        {locked ? <p className="text-caption text-ink-600">{t('merchant.zones.lastZone')}</p> : null}
        <button type="submit" hidden />
      </form>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent
          size="sm"
          title={t('merchant.zones.deleteTitle', { name: zone?.name ?? '' })}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button variant="danger" loading={busy} onClick={() => void remove()}>
                {t('merchant.zones.delete')}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-800">{t('merchant.zones.deleteBody')}</p>
        </DialogContent>
      </Dialog>
    </SheetContent>
  );
}
