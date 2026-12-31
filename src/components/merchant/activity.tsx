'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Activity, RefreshCw } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/dialog';
import { Field, NativeSelect } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { api, type Schemas } from '@/lib/api/client';
import { formatDate, formatDateTime, formatMoney, formatTime } from '@/lib/format';
import { businessDay } from '@/lib/merchant/orders';
import { translateDynamic, type Translate } from '@/i18n/translate';
import type { Locale } from '@/i18n/config';
import { useHref, useLocale, useT } from '@/i18n/client';

type Entry = Schemas['ActivityEntry'];

/** Backend validators/audit.validators.ts: range ≤ 92 days, page ≤ 200. */
const PERIODS = { last7: 7, last30: 30, last92: 92 } as const;
type Period = keyof typeof PERIODS;
const PAGE = 100;

/** Areas group actions by their prefix (filtered on the loaded entries; the API filters exact actions only). */
const AREAS = {
  menu: ['menu.', 'combo.'],
  orders: ['order.', 'payment.', 'shift.', 'terminal.', 'delivery.'],
  team: ['staff.'],
  settings: ['restaurant.', 'zone.', 'pos.', 'hours.'],
  marketing: ['offer.', 'coupon.', 'review.'],
} as const;
type Area = 'all' | keyof typeof AREAS;
const areaOf = (action: string): Area => (Object.keys(AREAS) as (keyof typeof AREAS)[]).find((a) => AREAS[a].some((p) => action.startsWith(p))) ?? 'all';

/** `actor`: one staff member's entries, filtered on the server (M19), so older ones are reachable too. */
function useActivity(rid: string, period: Period, actor?: string) {
  return useInfiniteQuery({
    queryKey: ['merchant', rid, 'activity', period, actor ?? null],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const to = new Date();
      const from = new Date(to.getTime() - PERIODS[period] * 86_400_000);
      return (
        await api.GET('/api/v1/merchant/restaurants/{restaurantId}/activity', {
          params: {
            path: { restaurantId: rid },
            query: { from: from.toISOString(), to: to.toISOString(), limit: PAGE, ...(actor ? { actor } : {}), ...(pageParam ? { cursor: pageParam } : {}) },
          },
        })
      ).data!;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

const humanize = (s: string) => s.replace(/[._]/g, ' ');

/** The thing an entry is about, when the stored diff names it. */
function targetOf(e: Entry): string | null {
  for (const side of [e.after, e.before]) {
    if (!side) continue;
    for (const k of ['name', 'nameDa', 'code', 'orderNumber', 'option', 'variant', 'email', 'serial', 'date']) {
      const v = side[k];
      if (typeof v === 'string' && v) return v;
    }
  }
  return null;
}

/** Link to the entity's page, where there is one. */
function entityHref(e: Entry, rid: string): string | null {
  if (!e.entityId || e.action.endsWith('deleted')) return null;
  switch (e.entity) {
    case 'order':
      return `/merchant/${rid}/orders/${e.entityId}`;
    case 'menu_item':
      return `/merchant/${rid}/menu/items/${e.entityId}`;
    case 'combo':
      return `/merchant/${rid}/menu/combos/${e.entityId}`;
    case 'offer':
      return `/merchant/${rid}/marketing/offers`;
    case 'coupon':
      return `/merchant/${rid}/marketing/coupons`;
    case 'delivery_zone':
      return `/merchant/${rid}/settings/delivery-zones`;
    case 'driver_shift':
      return `/merchant/${rid}/deliveries/cash?shift=${e.entityId}`;
    default:
      return null;
  }
}

export const actionText = (t: Translate, action: string) => translateDynamic(t, `merchant.activity.actions.${action}`, humanize(action));
/** "owner", "cashier+kitchen", "admin:support", "device"… */
const roleText = (t: Translate, role: string) =>
  role
    .replace(/^admin:.*/, 'admin')
    .split('+')
    .map((r) => translateDynamic(t, `merchant.activity.roles.${r}`, humanize(r)))
    .join(' + ');

/** A stored value, readable: øre as money, booleans as yes/no, objects compact. */
function formatValue(key: string, v: unknown, t: Translate, locale: Locale): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'number' && /Ore$/.test(key)) return formatMoney(v, locale);
  if (typeof v === 'boolean') return v ? t('merchant.activity.yes') : t('merchant.activity.no');
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return formatDateTime(v, locale);
  if (typeof v === 'object') {
    const s = JSON.stringify(v);
    return s.length > 160 ? `${s.slice(0, 157)}…` : s;
  }
  return String(v);
}

/** `/merchant/[rid]/activity` (M19): who changed what, from the audit log. Read-only. */
export function ActivityPage() {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const { rid } = useMerchant();
  const [period, setPeriod] = useState<Period>('last7');
  const [area, setArea] = useState<Area>('all');
  const [person, setPerson] = useState('all');
  const [open, setOpen] = useState<Entry | null>(null);
  const everyone = useActivity(rid, period);
  // People are user ids; system/role actors ("role:…") stay a filter over the loaded entries.
  const actor = person !== 'all' && !person.startsWith('role:') ? person : undefined;
  const single = useActivity(rid, period, actor);
  const feed = actor ? single : everyone;
  const loaded = useMemo(() => everyone.data?.pages.flatMap((p) => p.items) ?? [], [everyone.data]);
  const all = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);
  const people = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of loaded) m.set(e.actor.userId ?? `role:${e.actor.role}`, e.actor.name ?? roleText(t, e.actor.role));
    return [...m].sort((a, b) => a[1].localeCompare(b[1], locale));
  }, [loaded, t, locale]);
  const shown = all.filter((e) => (area === 'all' || areaOf(e.action) === area) && (person === 'all' || (e.actor.userId ?? `role:${e.actor.role}`) === person));
  const days = useMemo(() => {
    const out: { day: string; items: Entry[] }[] = [];
    for (const e of shown) {
      const day = businessDay(0, new Date(e.createdAt));
      if (out.at(-1)?.day !== day) out.push({ day, items: [] });
      out.at(-1)!.items.push(e);
    }
    return out;
  }, [shown]);
  const today = businessDay(0);
  const yesterday = businessDay(-1);
  const dayTitle = (d: string) =>
    d === today ? t('merchant.activity.today') : d === yesterday ? t('merchant.activity.yesterday') : formatDate(`${d}T12:00:00Z`, locale);
  const filtered = area !== 'all' || person !== 'all';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={t('nav.activity')}
        description={t('merchant.activity.intro')}
        actions={
          <Button variant="outline" loading={feed.isRefetching && !feed.isFetchingNextPage} onClick={() => void feed.refetch()}>
            <RefreshCw aria-hidden className="size-4" />
            {t('merchant.activity.refresh')}
          </Button>
        }
      />
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t('merchant.activity.person')} className="w-56">
          <NativeSelect value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="all">{t('merchant.activity.everyone')}</option>
            {people.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('merchant.activity.area')} className="w-56">
          <NativeSelect value={area} onChange={(e) => setArea(e.target.value as Area)}>
            {(['all', ...Object.keys(AREAS)] as Area[]).map((a) => (
              <option key={a} value={a}>
                {t(`merchant.activity.areas.${a}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('merchant.reports.period')} className="w-56">
          <NativeSelect value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            {(Object.keys(PERIODS) as Period[]).map((p) => (
              <option key={p} value={p}>
                {t(`merchant.activity.periods.${p}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>

      {feed.isPending ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : feed.isError ? (
        <ErrorState error={feed.error} onRetry={() => void feed.refetch()} variant="page" />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<Activity />}
          title={filtered ? t('merchant.activity.noneFiltered') : t('merchant.activity.none')}
          body={feed.hasNextPage ? t('merchant.activity.filterLoaded', { count: all.length }) : undefined}
          className="rounded-lg border border-border-subtle bg-surface p-6 shadow-e1"
        />
      ) : (
        <div className="flex flex-col gap-6">
          {days.map(({ day, items }) => (
            <section key={day} aria-labelledby={`day-${day}`} className="rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
              <h2 id={`day-${day}`} className="mb-3 text-h3 font-bold text-ink-900">
                {dayTitle(day)}
              </h2>
              <ul className="divide-y divide-border-subtle">
                {items.map((e) => {
                  const target = targetOf(e);
                  const link = entityHref(e, rid);
                  const name = e.actor.name ?? roleText(t, e.actor.role);
                  return (
                    <li key={e.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-4">
                      <time dateTime={e.createdAt} className="tnum w-16 shrink-0 pt-1 text-caption whitespace-nowrap text-ink-600">
                        {formatTime(e.createdAt, locale)}
                      </time>
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <Avatar name={name} size="sm" />
                        <p className="min-w-0 flex-1 text-body text-ink-800">
                          <span className="font-semibold text-ink-900">{name}</span>{' '}
                          <Badge tone="neutral" size="sm">
                            {roleText(t, e.actor.role)}
                          </Badge>{' '}
                          {actionText(t, e.action)}
                          {target ? (
                            <>
                              {' '}
                              {link ? (
                                <Link href={href(link)} className="font-semibold text-brand-800 underline-offset-4 hover:underline">
                                  {target}
                                </Link>
                              ) : (
                                <span className="font-semibold text-ink-900">
                                  {target}
                                  {e.action.endsWith('deleted') ? ` ${t('merchant.activity.deleted')}` : ''}
                                </span>
                              )}
                            </>
                          ) : null}
                          {e.reason ? <span className="block text-caption text-ink-600">{t('merchant.activity.reason', { reason: e.reason })}</span> : null}
                        </p>
                        {e.before || e.after ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setOpen(e)}
                            aria-label={t('merchant.activity.detailsFor', { action: actionText(t, e.action) })}
                          >
                            {t('merchant.activity.details')}
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      {feed.hasNextPage ? (
        <Button variant="outline" className="self-center" loading={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>
          {t('merchant.activity.loadMore')}
        </Button>
      ) : null}
      {feed.hasNextPage && filtered && shown.length > 0 ? (
        <p className="text-center text-caption text-ink-600">{t('merchant.activity.filterLoaded', { count: all.length })}</p>
      ) : null}

      <Sheet open={!!open} onOpenChange={(next) => !next && setOpen(null)}>
        {open ? <DetailSheet entry={open} /> : null}
      </Sheet>
    </div>
  );
}

function DetailSheet({ entry: e }: { entry: Entry }) {
  const t = useT();
  const locale = useLocale();
  const keys = [...new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})])];
  return (
    <SheetContent className="max-w-xl" title={actionText(t, e.action)} description={formatDateTime(e.createdAt, locale)}>
      <div className="flex flex-col gap-4">
        <p className="text-body text-ink-800">
          {e.actor.name ?? roleText(t, e.actor.role)} · {roleText(t, e.actor.role)}
        </p>
        {e.reason ? <p className="text-body text-ink-800">{t('merchant.activity.reason', { reason: e.reason })}</p> : null}
        {keys.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-body">
              <caption className="sr-only">{t('merchant.activity.changes')}</caption>
              <thead className="text-caption text-ink-600">
                <tr className="border-b border-border-subtle">
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {t('merchant.activity.field')}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {t('merchant.activity.before')}
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    {t('merchant.activity.after')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle align-top">
                {keys.map((k) => (
                  <tr key={k}>
                    <th scope="row" className="py-2 pr-3 font-medium text-ink-900">
                      {translateDynamic(t, `merchant.activity.fields.${k}`, k)}
                    </th>
                    <td className="py-2 pr-3 break-words text-ink-700">{e.before ? formatValue(k, e.before[k], t, locale) : '—'}</td>
                    <td className="py-2 break-words text-ink-900">{e.after ? formatValue(k, e.after[k], t, locale) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </SheetContent>
  );
}
