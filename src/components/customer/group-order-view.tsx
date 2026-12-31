'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Lock, Users } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { isApiError } from '@/lib/api/errors';
import { useSession } from '@/lib/auth/session';
import { comboPartsText } from '@/lib/customer/combo';
import { customerErrorMessage } from '@/lib/customer/errors';
import {
  GROUP_NAME_MAX,
  GroupTokenContext,
  useGroupOrder,
  useJoinGroup,
  useRemoveGroupLine,
  useUpdateGroupLine,
  type GroupOrder,
} from '@/lib/customer/group-order';
import { nameOf } from '@/lib/customer/localized';
import { beforeTotalOre } from '@/lib/customer/offers';
import { useMenu } from '@/lib/customer/menu';
import { useHydrated } from '@/lib/use-hydrated';
import { formatMoney } from '@/lib/format';
import { useHref, useLocale, useT } from '@/i18n/client';
import { BeforePrice, OfferBadge } from './offer';
import { QtyStepper } from './qty-stepper';
import { Menu, MenuSkeleton } from './restaurant-view';

/** `/group/<token>` (F39): join with a name, add your own food; the host orders and pays. */
export function GroupOrderView() {
  const t = useT();
  const href = useHref();
  const { token } = useParams<{ token: string }>();
  const hydrated = useHydrated();
  const group = useGroupOrder(token);

  if (group.isPending || !hydrated) return <Skeleton className="h-72 rounded-lg" />;
  if (group.isError) {
    return isApiError(group.error) && group.error.status < 500 ? (
      <EmptyState
        variant="page"
        icon={<Users />}
        title={t('customer.group.goneTitle')}
        body={t('customer.group.goneBody')}
        action={
          <Button asChild variant="outline">
            <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
          </Button>
        }
      />
    ) : (
      <ErrorState variant="page" error={group.error} onRetry={() => group.refetch()} />
    );
  }

  const g = group.data;
  const locked = g.status !== 'open';
  return (
    <GroupTokenContext value={token}>
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-1">
          <p className="inline-flex items-center gap-1.5 text-caption font-semibold text-brand-800">
            <Users aria-hidden className="size-4" />
            {t('customer.group.badge')}
          </p>
          <h1 className="text-h1 font-bold text-ink-900">{t('customer.group.pageTitle', { host: g.hostName, name: g.restaurant.name ?? '' })}</h1>
          <p className="text-body text-ink-600">{t('customer.group.pageBody', { host: g.hostName })}</p>
        </header>
        {locked ? (
          <Alert tone="warning" title={t('customer.group.lockedTitle')}>
            {t('customer.group.lockedBody', { host: g.hostName })}
          </Alert>
        ) : null}
        {!g.me && !locked ? <Join token={token} /> : null}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="order-2 min-w-0 xl:order-1">{g.me && !locked && g.restaurant.slug ? <GroupMenu slug={g.restaurant.slug} /> : null}</div>
          <div className="order-1 xl:order-2">
            <SharedList token={token} group={g} />
          </div>
        </div>
      </div>
    </GroupTokenContext>
  );
}

function GroupMenu({ slug }: { slug: string }) {
  const menu = useMenu(slug);
  if (menu.isPending) return <MenuSkeleton />;
  if (menu.isError) return <ErrorState error={menu.error} onRetry={() => menu.refetch()} />;
  return <Menu categories={menu.data.categories} combos={menu.data.combos ?? []} popular={menu.data.popular ?? []} />;
}

function Join({ token }: { token: string }) {
  const t = useT();
  const session = useSession();
  const join = useJoinGroup(token);
  const [name, setName] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const value = name ?? session.data?.user.firstName ?? '';
  return (
    <form
      noValidate
      className="flex max-w-lg flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (value.trim()) join.mutate(value.trim());
      }}
    >
      <h2 className="text-h3 font-bold text-ink-900">{t('customer.group.joinTitle')}</h2>
      <FormError message={join.isError ? customerErrorMessage(t, join.error) : null} />
      <Field
        label={t('customer.group.yourName')}
        hint={t('customer.group.joinHint')}
        required
        error={tried && !value.trim() ? t('auth.errors.required') : undefined}
      >
        <Input value={value} maxLength={GROUP_NAME_MAX} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" loading={join.isPending} className="self-start">
        {t('customer.group.join')}
      </Button>
    </form>
  );
}

function SharedList({ token, group: g }: { token: string; group: GroupOrder }) {
  const t = useT();
  const locale = useLocale();
  const update = useUpdateGroupLine(token);
  const remove = useRemoveGroupLine(token);
  const busy = update.isPending || remove.isPending;
  const fail = (error: unknown) => toast.error({ title: customerErrorMessage(t, error) });
  const people = [{ id: null as string | null, name: g.hostName }, ...g.participants];
  const mineFirst = people.sort((a, b) => Number(b.id === g.me?.id) - Number(a.id === g.me?.id));
  return (
    <aside
      aria-labelledby="group-list"
      className="flex flex-col rounded-lg border border-border-subtle bg-surface shadow-e1 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)]"
    >
      <h2 id="group-list" className="flex items-center gap-2 border-b border-border-subtle px-4 py-3 text-h3 font-bold text-ink-900">
        {t('customer.group.list')}
        {g.status !== 'open' ? <Lock aria-hidden className="size-4 text-ink-500" /> : null}
      </h2>
      <ul className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto px-4">
        {mineFirst.map((person) => {
          const mine = !!g.me && person.id === g.me.id;
          const lines = g.lines.filter((l) => l.participantId === person.id);
          return (
            <li key={person.id ?? 'host'} className="py-3">
              <p className="flex items-center gap-2 text-body font-semibold text-ink-900">
                <span className="min-w-0 truncate">{person.name}</span>
                {mine ? <Badge size="sm">{t('customer.group.you')}</Badge> : null}
              </p>
              {lines.length ? (
                <ul className="mt-1 flex flex-col gap-2">
                  {lines.map((line) => {
                    const name = nameOf(locale, { nameDa: line.nameDa ?? '', nameEn: line.nameEn });
                    const details = [
                      line.variant ? nameOf(locale, line.variant) : null,
                      ...line.options.map((o) => nameOf(locale, o)),
                      comboPartsText(locale, line.combo),
                    ]
                      .filter(Boolean)
                      .join(', ');
                    return (
                      <li key={line.id} className="text-body text-ink-800">
                        <div className="tnum flex justify-between gap-3">
                          <span className="min-w-0">
                            {mine && g.status === 'open' ? '' : `${line.qty} × `}
                            {name}
                          </span>
                          <span className="shrink-0 text-right">
                            {formatMoney(line.lineTotalOre, locale)}
                            {beforeTotalOre(line) ? <BeforePrice ore={beforeTotalOre(line)!} className="block text-caption" /> : null}
                          </span>
                        </div>
                        {line.offer ? <OfferBadge offer={line.offer} /> : null}
                        {details ? <p className="text-caption text-ink-600">{details}</p> : null}
                        {line.note ? <p className="text-caption italic text-ink-600">“{line.note}”</p> : null}
                        {!line.available ? <p className="text-caption font-semibold text-danger-ink">{t('customer.cart.unavailable')}</p> : null}
                        {mine && g.status === 'open' ? (
                          <QtyStepper
                            className="mt-1"
                            size="sm"
                            value={line.qty}
                            label={name}
                            disabled={busy}
                            onChange={(qty) => update.mutate({ lineId: line.id, qty }, { onError: fail })}
                            onRemove={() => remove.mutate(line.id, { onError: fail })}
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-caption text-ink-600">{t('customer.group.nothingYet')}</p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="tnum flex justify-between border-t border-border-subtle p-4 text-body font-semibold text-ink-900">
        <span>{t('customer.cart.subtotal')}</span>
        <span>{formatMoney(g.subtotalOre, locale)}</span>
      </p>
    </aside>
  );
}
