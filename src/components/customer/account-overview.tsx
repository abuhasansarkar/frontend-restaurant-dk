'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Bell, ChevronRight, Gift, Heart, LogOut, MapPin, Receipt, Shield, User } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api/client';
import { useLogout } from '@/lib/auth/use-logout';
import { useFavorites, useNotifications, useSavedAddresses } from '@/lib/customer/account';
import { FINAL_STATUSES, useMyOrders, type MyCheckout } from '@/lib/customer/checkout';
import { customerErrorMessage } from '@/lib/customer/errors';
import { useHref, useT } from '@/i18n/client';
import { useRewards } from '@/lib/customer/rewards';
import { useAccount } from './account-area';
import { OrderCard } from './order-card';
import { RestaurantLogo } from './restaurant-images';

/** `/account`: running orders first, then what is worth fixing, shortcuts, recent orders and favourites. */
export function AccountOverview() {
  const t = useT();
  const href = useHref();
  const user = useAccount();
  const logout = useLogout('/login');
  const orders = useMyOrders(true);
  const favorites = useFavorites();
  const addresses = useSavedAddresses();
  const notifications = useNotifications();
  const rewards = useRewards();

  const items = orders.data?.pages.flatMap((p) => p.items) ?? [];
  const isActive = (c: MyCheckout) => c.orders.some((o) => !FINAL_STATUSES.has(o.status));
  const active = items.filter(isActive);
  const recent = items.filter((c) => !isActive(c)).slice(0, 3);
  const saved = favorites.data ?? [];
  const unread = notifications.data?.pages[0]?.unread;
  const name = user.firstName?.trim();
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');

  return (
    <div className="flex flex-col gap-8">
      <header className="flex items-center gap-4">
        <Avatar name={fullName || user.email || '?'} size="lg" />
        <div className="min-w-0">
          <h1 className="truncate text-h1 font-bold text-ink-900">{name ? t('customer.overview.title', { name }) : t('customer.overview.titleNoName')}</h1>
          <p className="text-body text-ink-600">{t('customer.overview.intro')}</p>
        </div>
      </header>

      <Todos />

      {active.length ? (
        <Section id="active" title={t('customer.overview.activeTitle')}>
          <Cards items={active} />
        </Section>
      ) : null}

      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        <Shortcut href="/account/orders" icon={<Receipt />} title={t('customer.account.orders')} text={t('customer.overview.ordersHint')} />
        <Shortcut
          href="/account/favourites"
          icon={<Heart />}
          title={t('customer.account.favourites')}
          text={favorites.data && (saved.length ? t('customer.overview.favouriteCount', { count: saved.length }) : t('customer.overview.noFavourites'))}
        />
        <Shortcut
          href="/account/addresses"
          icon={<MapPin />}
          title={t('customer.account.addresses')}
          text={
            addresses.data &&
            (addresses.data.length ? t('customer.overview.savedAddresses', { count: addresses.data.length }) : t('customer.overview.noAddresses'))
          }
        />
        <Shortcut
          href="/account/notifications"
          icon={<Bell />}
          title={t('customer.account.notifications')}
          text={unread === undefined ? undefined : unread ? t('customer.overview.unread', { count: unread }) : t('customer.overview.noUnread')}
          highlight={!!unread}
        />
        <Shortcut
          href="/account/rewards"
          icon={<Gift />}
          title={t('customer.account.rewards')}
          text={
            rewards.data &&
            (rewards.data.rewards.length
              ? t('customer.rewards.readyCount', { count: rewards.data.rewards.length })
              : t('customer.rewards.cardCount', { count: rewards.data.cards.length }))
          }
          highlight={!!rewards.data?.rewards.length}
        />
        <Shortcut href="/account/profile" icon={<User />} title={t('customer.account.profile')} text={t('customer.overview.profileHint')} />
        <Shortcut href="/account/privacy" icon={<Shield />} title={t('customer.account.privacy')} text={t('customer.overview.privacyHint')} />
      </ul>

      <Section id="recent" title={t('customer.overview.recentTitle')} more={recent.length ? '/account/orders' : undefined}>
        {orders.isPending ? (
          <Skeleton className="h-36 rounded-lg" />
        ) : orders.isError ? (
          <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
        ) : recent.length ? (
          <Cards items={recent} />
        ) : (
          <EmptyState
            icon={<Receipt />}
            title={t('customer.history.emptyTitle')}
            body={t('customer.history.emptyBody')}
            className="rounded-lg border border-border-subtle bg-surface p-6"
            action={
              <Button asChild>
                <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
              </Button>
            }
          />
        )}
      </Section>

      {saved.length ? (
        <Section id="favourites" title={t('customer.overview.favouritesTitle')} more="/account/favourites">
          <ul className="flex flex-wrap gap-3">
            {saved.slice(0, 6).map((f) => (
              <li key={f.restaurantId} className="max-w-full">
                <Link
                  href={href(`/r/${f.slug}`)}
                  className="flex h-12 items-center gap-2 rounded-full border border-border-subtle bg-surface py-1 pr-4 pl-1 shadow-e1 transition-shadow hover:shadow-e2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                >
                  <span className="size-10 shrink-0 overflow-hidden rounded-full">
                    <RestaurantLogo logo={f.logo} name={f.name} />
                  </span>
                  <span className="truncate text-body font-semibold text-ink-900">{f.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {/* The side menu has this button on large screens. */}
      <Button variant="outline" className="self-start lg:hidden" onClick={() => void logout()}>
        <LogOut aria-hidden className="size-4" />
        {t('customer.account.logout')}
      </Button>
    </div>
  );
}

function Cards({ items }: { items: MyCheckout[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((c) => (
        <li key={c.id}>
          <OrderCard checkout={c} headingLevel="h3" />
        </li>
      ))}
    </ul>
  );
}

function Section({ id, title, more, children }: { id: string; title: string; more?: string; children: ReactNode }) {
  const t = useT();
  const href = useHref();
  return (
    <section aria-labelledby={`overview-${id}`} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id={`overview-${id}`} className="text-h3 font-bold text-ink-900">
          {title}
        </h2>
        {more ? (
          <Link
            href={href(more)}
            className="rounded-md px-1 text-body font-semibold text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-brand-600"
          >
            {t('customer.overview.seeAll')}
            <span className="sr-only">: {title}</span>
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Shortcut({ href: to, icon, title, text, highlight }: { href: string; icon: ReactNode; title: string; text?: string; highlight?: boolean }) {
  const href = useHref();
  return (
    <li>
      <Link
        href={href(to)}
        className="flex h-full min-h-18 flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-3 sm:flex-row sm:items-center sm:gap-3 sm:p-4 shadow-e1 transition-shadow hover:shadow-e2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-100 text-brand-900 [&_svg]:size-5">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold text-ink-900">{title}</span>
          <span className={highlight ? 'block text-caption font-semibold text-brand-800' : 'block text-caption text-ink-600'}>{text ?? '\u00a0'}</span>
        </span>
        <ChevronRight aria-hidden className="hidden size-5 shrink-0 text-ink-500 sm:block" />
      </Link>
    </li>
  );
}

/** What the customer should still fix: an unverified email, a missing or unverified phone. */
function Todos() {
  const t = useT();
  const href = useHref();
  const user = useAccount();
  const [mail, setMail] = useState<'idle' | 'sending' | 'sent'>('idle');
  const phoneText = !user.phone ? t('customer.overview.todoPhone') : !user.phoneVerified ? t('customer.overview.todoPhoneVerify') : null;
  const emailOpen = !!user.email && !user.emailVerified;
  if (!phoneText && !emailOpen) return null;

  async function resend() {
    setMail('sending');
    try {
      await api.POST('/api/v1/auth/verify-email/resend', { body: { email: user.email! } });
      setMail('sent');
    } catch (err) {
      toast.error({ title: customerErrorMessage(t, err) });
      setMail('idle');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {emailOpen ? (
        <Alert tone="warning">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span>{t('customer.overview.todoEmail')}</span>
            {mail === 'sent' ? (
              <span role="status" className="font-semibold">
                {t('customer.profile.resetSent')}
              </span>
            ) : (
              <Button size="sm" variant="outline" loading={mail === 'sending'} onClick={() => void resend()}>
                {t('auth.verify.sendNewLink')}
              </Button>
            )}
          </span>
        </Alert>
      ) : null}
      {phoneText ? (
        <Alert tone="info">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span>{phoneText}</span>
            <Button asChild size="sm" variant="outline">
              <Link href={href('/account/profile')}>{t('customer.profile.addPhone')}</Link>
            </Button>
          </span>
        </Alert>
      ) : null}
    </div>
  );
}
