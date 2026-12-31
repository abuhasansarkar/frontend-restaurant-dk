'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Bike, Clock, Gift, Info, MapPin, Phone, Plus, Search, Star, Store, UtensilsCrossed } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { Sheet, SheetContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { isApiError } from '@/lib/api/errors';
import { useAddToOrder } from '@/lib/customer/add-to-order';
import { rewardText } from '@/lib/customer/rewards';
import { customerErrorMessage } from '@/lib/customer/errors';
import { ApiImage, imageUrl } from '@/lib/customer/api-image';
import { usePlatformImages } from '@/lib/customer/platform';
import { RestaurantCover, RestaurantLogo } from './restaurant-images';
import { recentActions } from '@/lib/customer/recent';
import { locationActions, useLocationState } from '@/lib/customer/location';
import { descriptionOf, nameOf } from '@/lib/customer/localized';
import { useMenu, useRestaurant, useReviews, type MenuCategory, type MenuItem, type PublicRestaurant } from '@/lib/customer/menu';
import { comboHasSupplements, type PublicCombo } from '@/lib/customer/combo';
import { cn } from '@/lib/cn';
import { formatDate, formatEtaRange, formatMoney, formatNumber, formatPhone, formatRating, formatTime } from '@/lib/format';
import type { Locale } from '@/i18n/config';
import { useHref, useLocale, useT } from '@/i18n/client';
import { useDebounced } from '@/lib/use-debounced';
import { AgeBadge, useAgeBlocked } from './age-limit';
import { CartBar, CartRail } from './cart-rail';
import { FavouriteButton } from './favourite-button';
import { ComboDialog } from './combo-dialog';
import { GroupOrderButton } from './group-order-panel';
import { ItemDialog } from './item-dialog';
import { ItemPrice, OfferBadge, OfferTime } from './offer';
import { RestaurantRail } from './restaurant-rail';

/** "10:00" → "10.00" in Danish, unchanged in English. */
function clock(value: string, locale: Locale) {
  return locale === 'da' ? value.replace(':', '.') : value;
}

function weekdayName(weekday: number, locale: Locale) {
  // 1 Jan 2024 was a Monday, so ISO weekday n is 2024-01-0n.
  return new Intl.DateTimeFormat(locale === 'da' ? 'da-DK' : 'en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, weekday)));
}

function normalise(text: string) {
  return text
    .toLocaleLowerCase('da')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

/** C04 — restaurant header, menu with category navigation and search, reviews, cart rail. */
export function RestaurantView() {
  const t = useT();
  const { slug } = useParams<{ slug: string }>();
  const location = useLocationState();
  const at = location?.address ?? null;
  const restaurant = useRestaurant(slug, location === undefined ? undefined : at);
  const menu = useMenu(slug);
  const seen = restaurant.data;

  // Remember the visit on this device for "Senest set" on home and search.
  useEffect(() => {
    if (seen) recentActions.add({ id: seen.id, slug: seen.slug, name: seen.name, logo: imageUrl(seen.logo) });
  }, [seen]);

  if (restaurant.isPending || location === undefined) return <RestaurantSkeleton />;
  if (restaurant.isError) {
    return isApiError(restaurant.error) && restaurant.error.status === 404 ? (
      <EmptyState
        variant="page"
        icon={<Store />}
        title={t('customer.restaurant.notFoundTitle')}
        body={t('customer.restaurant.notFoundBody')}
        action={<BrowseLink />}
      />
    ) : (
      <ErrorState variant="page" error={restaurant.error} onRetry={() => restaurant.refetch()} />
    );
  }

  const r = restaurant.data;
  return (
    <div className="flex flex-col gap-6 pb-20 xl:pb-0">
      <RestaurantHeader restaurant={r} />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-10">
          {menu.isPending ? (
            <MenuSkeleton />
          ) : menu.isError ? (
            <ErrorState error={menu.error} onRetry={() => menu.refetch()} />
          ) : (
            <Menu categories={menu.data.categories} combos={menu.data.combos ?? []} popular={menu.data.popular ?? []} />
          )}
          <Reviews slug={slug} />
          <RestaurantRail id="rail-explore" title={t('customer.rails.moreToExplore')} filters={{}} excludeId={r.id} min={2} />
        </div>
        <div className="hidden xl:block">
          <CartRail restaurantId={r.id} />
        </div>
      </div>
      <CartBar className="xl:hidden" />
    </div>
  );
}

function BrowseLink() {
  const t = useT();
  const href = useHref();
  return (
    <Button asChild variant="outline">
      <Link href={href('/restaurants')}>{t('customer.cart.browse')}</Link>
    </Button>
  );
}

function RestaurantHeader({ restaurant: r }: { restaurant: PublicRestaurant }) {
  const t = useT();
  const locale = useLocale();
  const location = useLocationState();
  const mode = location?.mode ?? 'delivery';
  const [infoOpen, setInfoOpen] = useState(false);
  const standardCover = usePlatformImages().data?.restaurant_cover;
  const hasCover = !!(r.cover ?? standardCover);
  // Null when the restaurant does not offer this service at all.
  const service = r.status[mode] ?? { open: false, acceptingOrders: false, closesAt: null, lastOrderAt: null, nextOpenAt: null };
  const delivery = r.eligibility?.delivery;
  const pickup = r.eligibility?.pickup;
  const eta = mode === 'delivery' ? delivery : pickup;

  let notice: { tone: 'warning' | 'info' | 'danger'; text: string; action?: 'pickup' | 'delivery' } | null = null;
  if (r.status.state === 'paused') {
    notice = {
      tone: 'warning',
      text: r.status.pausedUntil ? t('customer.restaurant.pausedUntil', { time: formatTime(r.status.pausedUntil, locale) }) : t('customer.restaurant.paused'),
    };
  } else if (!service.open) {
    const next = service.nextOpenAt ?? r.status.nextOpenAt;
    notice = {
      tone: 'info',
      text: next
        ? `${t('customer.restaurant.closedNow')} · ${t('customer.restaurant.opensNext', { when: `${formatDate(next, locale)} ${formatTime(next, locale)}` })}`
        : t('customer.restaurant.closedNow'),
    };
  }
  if (mode === 'delivery' && delivery && !delivery.ok) {
    notice = {
      tone: 'warning',
      text:
        delivery.reason === 'DELIVERY_DISABLED'
          ? t('customer.restaurant.deliveryDisabled')
          : location?.address && !location.address.providerId
            ? t('customer.restaurant.outOfAreaPostcode', { area: location.address.text })
            : t('customer.restaurant.outOfArea'),
      action: r.pickupEnabled ? 'pickup' : undefined,
    };
  } else if (mode === 'pickup' && pickup && !pickup.ok) {
    notice = { tone: 'warning', text: t('customer.restaurant.pickupDisabled'), action: r.deliveryEnabled ? 'delivery' : undefined };
  }

  return (
    <header className="flex flex-col gap-4">
      <div className={cn('relative -mx-4 overflow-hidden bg-brand-100 md:mx-0 md:rounded-xl', hasCover ? 'h-40 md:h-56' : 'h-24 md:h-32')}>
        <RestaurantCover cover={r.cover} size="full" loading="eager" className="size-full" />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <span className="relative -mt-14 size-20 shrink-0 overflow-hidden rounded-xl border-4 border-surface bg-surface shadow-e2 md:size-24">
          <RestaurantLogo logo={r.logo} name={r.name} size="card" loading="eager" className="text-h1" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-h1 font-bold text-ink-900">{r.name}</h1>
          <p className="text-body text-ink-600">{r.cuisines.map((c) => nameOf(locale, c)).join(' · ')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GroupOrderButton restaurantId={r.id} name={r.name} />
          <FavouriteButton restaurantId={r.id} name={r.name} />
          <Button variant="outline" onClick={() => setInfoOpen(true)}>
            <Info aria-hidden />
            {t('customer.restaurant.info')}
          </Button>
        </div>
      </div>

      <ul className="tnum flex flex-wrap items-center gap-x-5 gap-y-2 text-body text-ink-800">
        {r.rating ? (
          <li className="inline-flex items-center gap-1.5">
            <Star aria-hidden className="size-5 fill-rating text-rating" />
            <span className="font-semibold">{formatRating(r.rating.average, locale)}</span>
            <a href="#reviews" className="text-ink-600 underline-offset-4 hover:underline">
              {t('customer.restaurant.ratingCount', { count: r.rating.count })}
            </a>
          </li>
        ) : null}
        <li>
          <Badge tone={r.status.state === 'open' && service.open ? 'success' : r.status.state === 'paused' ? 'warning' : 'neutral'}>
            {r.status.state === 'open' && service.open ? t('customer.card.open') : t('customer.card.closed')}
          </Badge>
        </li>
        {service.open && service.lastOrderAt ? (
          <li className="text-caption text-ink-600">{t('customer.restaurant.lastOrder', { time: formatTime(service.lastOrderAt, locale) })}</li>
        ) : null}
        {eta?.ok && eta.etaMin !== null && eta.etaMax !== null ? (
          <li className="inline-flex items-center gap-1.5">
            <Clock aria-hidden className="size-5 text-ink-500" />
            {formatEtaRange(eta.etaMin, eta.etaMax)}
          </li>
        ) : null}
        {mode === 'delivery' && delivery?.ok && delivery.deliveryFeeOre !== null ? (
          <li className="inline-flex items-center gap-1.5">
            <Bike aria-hidden className="size-5 text-ink-500" />
            {delivery.deliveryFeeOre === 0
              ? t('customer.card.freeDelivery')
              : t('customer.card.deliveryFee', { fee: formatMoney(delivery.deliveryFeeOre, locale) })}
          </li>
        ) : null}
        {mode === 'delivery' && delivery?.ok && delivery.minOrderOre ? (
          <li>{t('customer.card.minOrder', { amount: formatMoney(delivery.minOrderOre, locale) })}</li>
        ) : null}
        {mode === 'pickup' && pickup?.distanceM !== null && pickup?.distanceM !== undefined ? (
          <li className="inline-flex items-center gap-1.5">
            <Store aria-hidden className="size-5 text-ink-500" />
            {t('customer.restaurant.pickupDistance', { km: formatNumber(Math.round(pickup.distanceM / 100) / 10, locale) })}
          </li>
        ) : null}
      </ul>

      {r.loyalty ? (
        <p className="flex items-start gap-2 rounded-md bg-brand-50 px-4 py-3 text-body text-ink-900">
          <Gift aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-700" />
          <span>
            {t('customer.rewards.terms', { n: r.loyalty.ordersRequired, reward: rewardText(t, locale, r.loyalty.reward) })}
            {r.loyalty.minOrderOre ? ` ${t('customer.rewards.minOrder', { amount: formatMoney(r.loyalty.minOrderOre, locale) })}` : ''}
          </span>
        </p>
      ) : null}

      {!location?.address ? (
        <Alert tone="info">{t('customer.restaurant.chooseAddressFirst')}</Alert>
      ) : notice ? (
        <Alert
          tone={notice.tone}
          action={
            notice.action ? (
              <Button size="sm" variant="outline" onClick={() => locationActions.setMode(notice.action!)}>
                {notice.action === 'pickup' ? t('customer.restaurant.usePickup') : t('customer.restaurant.useDelivery')}
              </Button>
            ) : undefined
          }
        >
          {notice.text}
        </Alert>
      ) : null}

      <InfoSheet restaurant={r} open={infoOpen} onOpenChange={setInfoOpen} />
    </header>
  );
}

function InfoSheet({ restaurant: r, open, onOpenChange }: { restaurant: PublicRestaurant; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const locale = useLocale();
  const description = descriptionOf(locale, r);
  const days = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    intervals: r.openingHours.filter((h) => h.weekday === weekday),
  }));
  const serviceLabel = (s: string) => (s === 'all' ? '' : ` (${t(`customer.mode.${s as 'delivery' | 'pickup'}`)})`);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={r.name}>
        <div className="flex flex-col gap-6 text-body text-ink-800">
          {description ? <p>{description}</p> : null}
          {r.address ? (
            <section>
              <h3 className="mb-1 font-semibold text-ink-900">{t('customer.restaurant.address')}</h3>
              <p className="flex items-start gap-2">
                <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-ink-500" />
                <a
                  className="underline-offset-4 hover:underline"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.address.street}, ${r.address.postcode} ${r.address.city}`)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {r.address.street}, {r.address.postcode} {r.address.city}
                </a>
              </p>
            </section>
          ) : null}
          {r.phone ? (
            <section>
              <h3 className="mb-1 font-semibold text-ink-900">{t('customer.restaurant.phone')}</h3>
              <p className="flex items-center gap-2">
                <Phone aria-hidden className="size-5 text-ink-500" />
                <a className="tnum underline-offset-4 hover:underline" href={`tel:${r.phone}`}>
                  {formatPhone(r.phone)}
                </a>
              </p>
            </section>
          ) : null}
          <section>
            <h3 className="mb-2 font-semibold text-ink-900">{t('customer.restaurant.openingHours')}</h3>
            <table className="tnum w-full text-left">
              <tbody>
                {days.map(({ weekday, intervals }) => (
                  <tr key={weekday} className="border-b border-border-subtle last:border-0">
                    <th scope="row" className="py-1.5 pr-4 font-normal capitalize">
                      {weekdayName(weekday, locale)}
                    </th>
                    <td className="py-1.5 text-right">
                      {intervals.length
                        ? intervals.map((h) => `${clock(h.opensAt, locale)}–${clock(h.closesAt, locale)}${serviceLabel(h.service)}`).join(', ')
                        : t('customer.restaurant.closedDay')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {r.specialHours.length ? (
            <section>
              <h3 className="mb-2 font-semibold text-ink-900">{t('customer.restaurant.specialHours')}</h3>
              <ul className="tnum flex flex-col gap-1">
                {r.specialHours.map((s) => (
                  <li key={s.id} className="flex justify-between gap-4">
                    <span>
                      {formatDate(`${s.date}T12:00:00Z`, locale)}
                      {s.note ? <span className="text-ink-600"> · {s.note}</span> : null}
                    </span>
                    <span>
                      {s.closed || !s.opensAt || !s.closesAt ? t('customer.restaurant.closedDay') : `${clock(s.opensAt, locale)}–${clock(s.closesAt, locale)}`}
                      {serviceLabel(s.service)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** A menu section: a category with its dishes and combos, or the "Menus" group for combos without a category. */
interface MenuSection {
  id: string;
  name: string;
  description: string | null;
  availableWindow: MenuCategory['availableWindow'] | null;
  items: MenuItem[];
  combos: PublicCombo[];
}

const COMBO_SECTION = 'combos';
/** With the whole menu on offer, the strip on top shows only the first dishes. */
const MAX_OFFER_CARDS = 12;
const rail = '-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden';

/** The menu with its dish dialogs; also on a group order's page, where "add" goes to the shared list. */
export function Menu({ categories, combos, popular }: { categories: MenuCategory[]; combos: PublicCombo[]; popular: string[] }) {
  const t = useT();
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query, 150);
  // `?item=<id>` (from search results) opens that dish straight away.
  const linkedItem = useSearchParams().get('item');
  const [openItemId, setOpenItemId] = useState<string | null>(linkedItem);
  const [openCombo, setOpenCombo] = useState<PublicCombo | null>(null);
  const [active, setActive] = useState<string | null>(null);

  const sections = useMemo<MenuSection[]>(() => {
    const known = new Set(categories.map((c) => c.id));
    const loose = combos.filter((c) => !c.categoryId || !known.has(c.categoryId));
    const all: MenuSection[] = [
      ...(loose.length
        ? [{ id: COMBO_SECTION, name: t('customer.restaurant.combos'), description: null, availableWindow: null, items: [], combos: loose }]
        : []),
      ...categories.map((c) => ({
        id: c.id,
        name: nameOf(locale, c),
        description: descriptionOf(locale, c),
        availableWindow: c.availableWindow,
        items: c.items,
        combos: combos.filter((combo) => combo.categoryId === c.id),
      })),
    ];
    return all.filter((s) => s.items.length || s.combos.length);
  }, [categories, combos, locale, t]);

  const visible = useMemo(() => {
    const q = normalise(debounced.trim());
    if (!q) return sections;
    const matches = (v: { nameDa: string; nameEn?: string | null; descriptionDa?: string | null; descriptionEn?: string | null }) =>
      normalise([v.nameDa, v.nameEn, v.descriptionDa, v.descriptionEn].filter(Boolean).join(' ')).includes(q);
    return sections.map((s) => ({ ...s, items: s.items.filter(matches), combos: s.combos.filter(matches) })).filter((s) => s.items.length || s.combos.length);
  }, [sections, debounced]);

  // "Populære retter" from real orders (the API sends the most ordered item ids); until a restaurant has
  // enough sales, "Udvalgte" falls back to the first dish with a photo per category (the restaurant's order).
  const itemsById = useMemo(() => new Map(categories.flatMap((c) => c.items.map((i) => [i.id, i] as const))), [categories]);
  // Looked up again after every fetch: an open dish follows its price when an offer starts or ends.
  const openItem = openItemId ? itemsById.get(openItemId) : undefined;
  const onOffer = useMemo(() => [...itemsById.values()].filter((i) => i.offer).slice(0, MAX_OFFER_CARDS), [itemsById]);
  const { featured, isPopular } = useMemo(() => {
    const top = popular.map((id) => itemsById.get(id)).filter((i): i is MenuItem => !!i);
    if (top.length >= 3) return { featured: top, isPopular: true };
    return {
      featured: categories
        .map((c) => c.items.find((i) => i.image))
        .filter((i): i is MenuItem => !!i)
        .slice(0, 8),
      isPopular: false,
    };
  }, [categories, itemsById, popular]);

  // Highlight the category whose heading most recently scrolled past the sticky nav.
  useEffect(() => {
    const sections = visible.map((c) => document.getElementById(`cat-${c.id}`)).filter((el): el is HTMLElement => !!el);
    if (!sections.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id.slice(4));
      },
      { rootMargin: '-140px 0px -60% 0px' },
    );
    sections.forEach((s) => observer.observe(s));
    // Back above the first category (scrolled to the top): nothing is "current" any more.
    const onScroll = () => {
      if (sections[0]!.getBoundingClientRect().top > window.innerHeight * 0.4) setActive(null);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [visible]);

  if (!sections.length) {
    return <EmptyState icon={<UtensilsCrossed />} title={t('customer.restaurant.emptyMenu')} />;
  }

  return (
    <section aria-label={t('customer.restaurant.categories')} className="flex flex-col gap-6">
      <div className="sticky top-16 z-10 -mx-4 flex flex-col gap-3 border-b border-border-subtle bg-canvas/95 px-4 py-3 backdrop-blur md:mx-0 md:px-0">
        <label className="relative block max-w-md">
          <span className="sr-only">{t('customer.restaurant.searchMenu')}</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-500" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('customer.restaurant.searchMenu')} className="pl-10" />
        </label>
        {visible.length > 1 ? (
          <nav aria-label={t('customer.restaurant.categories')} className="-mx-1 overflow-x-auto">
            <ul className="flex gap-1 px-1 whitespace-nowrap">
              {visible.map((c) => (
                <li key={c.id}>
                  <a
                    href={`#cat-${c.id}`}
                    aria-current={active === c.id ? 'true' : undefined}
                    className={cn(
                      'inline-flex h-9 items-center rounded-full px-3 text-caption font-semibold focus-visible:outline-2 focus-visible:outline-brand-600',
                      active === c.id ? 'bg-ink-900 text-white' : 'text-ink-800 hover:bg-surface-sunken',
                    )}
                  >
                    {c.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>

      {!debounced.trim() && onOffer.length ? (
        <section aria-labelledby="offers-title" className="flex flex-col gap-3">
          <h2 id="offers-title" className="text-h2 font-bold text-ink-900">
            {t('customer.offer.now')}
          </h2>
          <ul className={rail}>
            {onOffer.map((item) => (
              <li key={item.id} className="w-44 shrink-0 snap-start sm:w-52">
                <FeaturedCard item={item} onOpen={() => setOpenItemId(item.id)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!debounced.trim() && featured.length >= 3 ? (
        <section aria-labelledby="featured-title" className="flex flex-col gap-3">
          <h2 id="featured-title" className="text-h2 font-bold text-ink-900">
            {isPopular ? t('customer.restaurant.popular') : t('customer.restaurant.featured')}
          </h2>
          {isPopular ? <p className="-mt-2 text-caption text-ink-600">{t('customer.restaurant.popularHint')}</p> : null}
          <ul className={rail}>
            {featured.map((item, i) => (
              <li key={item.id} className="w-44 shrink-0 snap-start sm:w-52">
                <FeaturedCard item={item} rank={isPopular ? i + 1 : undefined} onOpen={() => setOpenItemId(item.id)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {visible.length === 0 ? (
        <p role="status" className="py-10 text-center text-body text-ink-600">
          {t('customer.restaurant.noMatches')}
        </p>
      ) : (
        visible.map((c) => {
          const description = c.description;
          return (
            <section key={c.id} id={`cat-${c.id}`} aria-labelledby={`cat-${c.id}-title`} className="scroll-mt-40">
              <h2 id={`cat-${c.id}-title`} className="text-h2 font-bold text-ink-900">
                {c.name}
              </h2>
              {description ? <p className="text-body text-ink-600">{description}</p> : null}
              {c.availableWindow ? (
                <p className="text-caption text-ink-600">
                  {t('customer.restaurant.availableWindow', {
                    from: clock(c.availableWindow.from.slice(0, 5), locale),
                    until: clock(c.availableWindow.until.slice(0, 5), locale),
                  })}
                </p>
              ) : null}
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {c.combos.map((combo) => (
                  <li key={combo.id}>
                    <ComboRow combo={combo} itemsById={itemsById} onOpen={() => setOpenCombo(combo)} />
                  </li>
                ))}
                {c.items.map((item) => (
                  <li key={item.id}>
                    <MenuItemRow item={item} onOpen={() => setOpenItemId(item.id)} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      {openItem ? <ItemDialog item={openItem} open onOpenChange={(open) => !open && setOpenItemId(null)} /> : null}
      {openCombo ? <ComboDialog combo={openCombo} open onOpenChange={(open) => !open && setOpenCombo(null)} /> : null}
    </section>
  );
}

/** "+" on a dish: adds a plain dish at once; opens the dish when a choice is needed first. */
function QuickAdd({ item, onOpen, className }: { item: MenuItem; onOpen: () => void; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const mode = useLocationState()?.mode ?? 'delivery';
  const add = useAddToOrder();
  const blocked = useAgeBlocked(item.minAge);
  const name = nameOf(locale, item);
  const notInMode = mode === 'delivery' ? !item.deliveryAllowed : !item.pickupAllowed;
  const needsChoice = item.variants.length > 1 || item.modifierGroups.some((g) => g.minSelect > 0);

  async function onClick() {
    if (needsChoice || notInMode || blocked) return onOpen();
    try {
      await add.add({ itemId: item.id, variantId: item.variants[0]?.id, optionIds: [], qty: 1 });
      toast.success({ title: t('customer.item.added', { name }) });
    } catch (err) {
      toast.error({ title: customerErrorMessage(t, err) });
    }
  }

  return (
    <IconButton
      variant="secondary"
      label={t('customer.restaurant.quickAdd', { name })}
      loading={add.isPending}
      onClick={onClick}
      className={cn(
        'rounded-full border border-border-subtle bg-surface shadow-e2 transition-opacity hover:bg-surface-sunken',
        // Shown while the dish is hovered or focused; always on touch screens, which have no hover.
        'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 aria-busy:opacity-100 [@media(hover:none)]:opacity-100',
        className,
      )}
    >
      <Plus aria-hidden />
    </IconButton>
  );
}

function FeaturedCard({ item, rank, onOpen }: { item: MenuItem; rank?: number; onOpen: () => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div className="group relative h-full animate-rise-in transition-[translate] duration-300 ease-out-soft hover:-translate-y-0.5">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-border-subtle bg-surface text-left shadow-e1 transition-shadow duration-300 hover:shadow-e3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        <span className="relative block aspect-[4/3] w-full shrink-0 overflow-hidden bg-surface-sunken">
          <ApiImage
            image={item.image}
            size="card"
            alt=""
            className="absolute inset-0 size-full transition-transform duration-700 ease-out-soft group-hover:scale-105"
          />
          {rank ? (
            <span className="absolute top-2 left-2 rounded-full bg-ink-900/85 px-2 py-0.5 text-caption font-bold text-white">
              {t('customer.restaurant.popularRank', { rank })}
            </span>
          ) : null}
        </span>
        <span className="flex flex-1 flex-col gap-0.5 p-3">
          <span className="line-clamp-2 text-body font-semibold text-ink-900">
            {nameOf(locale, item)} <AgeBadge minAge={item.minAge} />
          </span>
          {item.offer ? <OfferBadge offer={item.offer} className="my-0.5 self-start" /> : null}
          <span className="mt-auto text-caption font-semibold text-ink-800">
            <ItemPrice item={item} />
            <OfferTime item={item} />
          </span>
        </span>
      </button>
      <QuickAdd item={item} onOpen={onOpen} className="absolute top-2 right-2" />
    </div>
  );
}

function MenuItemRow({ item, onOpen }: { item: MenuItem; onOpen: () => void }) {
  const t = useT();
  const locale = useLocale();
  const mode = useLocationState()?.mode ?? 'delivery';
  const description = descriptionOf(locale, item);
  const notInMode = mode === 'delivery' ? !item.deliveryAllowed : !item.pickupAllowed;
  return (
    <div className="group relative h-full animate-rise-in transition-[translate] duration-300 ease-out-soft hover:-translate-y-0.5">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        className={cn(
          'flex h-full w-full gap-3 rounded-lg border border-border-subtle bg-surface p-4 text-left shadow-e1 transition-shadow duration-300 hover:shadow-e3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
          !item.image && 'pr-16',
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-body-lg font-semibold text-ink-900">
            {nameOf(locale, item)} <AgeBadge minAge={item.minAge} />
          </span>
          {description ? <span className="line-clamp-2 text-caption text-ink-600">{description}</span> : null}
          <span className="mt-auto flex flex-wrap items-center gap-2 pt-1">
            <span className="text-body font-semibold text-ink-900">
              <ItemPrice item={item} />
            </span>
            {item.offer ? <OfferBadge offer={item.offer} /> : null}
            {notInMode ? (
              <Badge tone="neutral" size="sm">
                {item.deliveryAllowed ? t('customer.restaurant.deliveryOnly') : t('customer.restaurant.pickupOnlyItem')}
              </Badge>
            ) : null}
            <OfferTime item={item} className="w-full" />
          </span>
        </span>
        {item.image ? (
          <span className="relative size-24 shrink-0 overflow-hidden rounded-md bg-surface-sunken md:size-28">
            <ApiImage
              image={item.image}
              size="thumb"
              alt=""
              className="absolute inset-0 size-full transition-transform duration-700 ease-out-soft group-hover:scale-105"
            />
          </span>
        ) : null}
      </button>
      <QuickAdd item={item} onOpen={onOpen} className="absolute right-6 bottom-6" />
    </div>
  );
}

function ComboRow({ combo, itemsById, onOpen }: { combo: PublicCombo; itemsById: Map<string, MenuItem>; onOpen: () => void }) {
  const t = useT();
  const locale = useLocale();
  const description = descriptionOf(locale, combo);
  const parts = combo.slots.map((s) => nameOf(locale, s)).join(' · ');
  // The combo's own photo, else the first pictured choice of up to three slots.
  const partPhotos = combo.slots
    .map((slot) => slot.choices.map((c) => itemsById.get(c.itemId)?.image).find(Boolean))
    .filter((img): img is NonNullable<MenuItem['image']> => !!img)
    .slice(0, 3);
  const images = combo.image ? [combo.image] : partPhotos;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="flex h-full w-full gap-3 rounded-lg border border-border-subtle bg-surface p-4 text-left shadow-e1 transition-shadow duration-300 hover:shadow-e3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-body-lg font-semibold text-ink-900">{nameOf(locale, combo)}</span>
          <Badge tone="action" size="sm">
            {t('customer.combo.badge')}
          </Badge>
          <AgeBadge minAge={combo.minAge} />
        </span>
        <span className="line-clamp-2 text-caption text-ink-600">{description ?? parts}</span>
        <span className="tnum mt-auto pt-1 text-body font-semibold text-ink-900">
          {comboHasSupplements(combo) ? t('customer.restaurant.from', { price: formatMoney(combo.fromPriceOre, locale) }) : formatMoney(combo.priceOre, locale)}
        </span>
      </span>
      {images.length ? (
        <span aria-hidden className="relative size-24 shrink-0 overflow-hidden rounded-md bg-surface-sunken sm:size-28">
          {images.length === 1 ? (
            <ApiImage image={images[0]} size="thumb" alt="" className="absolute inset-0 size-full" />
          ) : (
            <span className={cn('grid size-full gap-0.5', images.length === 2 ? 'grid-cols-2' : 'grid-cols-2 grid-rows-2')}>
              {images.map((img, i) => (
                <span key={i} className={cn('relative overflow-hidden', images.length === 3 && i === 0 && 'row-span-2')}>
                  <ApiImage image={img} size="thumb" alt="" className="absolute inset-0 size-full" />
                </span>
              ))}
            </span>
          )}
        </span>
      ) : null}
    </button>
  );
}

function Reviews({ slug }: { slug: string }) {
  const t = useT();
  const locale = useLocale();
  const reviews = useReviews(slug);
  const items = reviews.data?.pages.flatMap((p) => p.items) ?? [];
  const rating = reviews.data?.pages[0]?.rating;

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="flex scroll-mt-40 flex-col gap-4">
      <h2 id="reviews-title" className="flex items-center gap-3 text-h2 font-bold text-ink-900">
        {t('customer.restaurant.reviews')}
        {rating && rating.count ? (
          <span className="tnum inline-flex items-center gap-1 text-body font-semibold text-ink-800">
            <Star aria-hidden className="size-5 fill-rating text-rating" />
            {formatRating(rating.average, locale)}
            <span className="font-normal text-ink-600">({rating.count})</span>
          </span>
        ) : null}
      </h2>
      {reviews.isPending ? (
        <Skeleton className="h-24" />
      ) : reviews.isError ? (
        <ErrorState error={reviews.error} onRetry={() => reviews.refetch()} />
      ) : items.length === 0 ? (
        <p className="text-body text-ink-600">{t('customer.restaurant.noReviews')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((review) => (
            <li key={review.id} className="rounded-lg border border-border-subtle bg-surface p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold text-ink-900">{review.author}</p>
                <p className="text-caption text-ink-600">{formatDate(review.createdAt, locale)}</p>
              </div>
              <p className="mt-1 flex gap-0.5" role="img" aria-label={t('customer.card.ratingLabel', { rating: review.rating, count: 1 })}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} aria-hidden className={cn('size-4', n <= review.rating ? 'fill-rating text-rating' : 'text-ink-300')} />
                ))}
              </p>
              {review.comment ? <p className="mt-2 text-body text-ink-800">{review.comment}</p> : null}
              {review.reply ? (
                <div className="mt-3 rounded-md bg-surface-sunken p-3 text-caption text-ink-800">
                  <p className="font-semibold text-ink-900">{t('customer.restaurant.reply')}</p>
                  <p>{(review.reply as { text: string }).text}</p>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {reviews.hasNextPage ? (
        <Button variant="outline" className="self-start" loading={reviews.isFetchingNextPage} onClick={() => reviews.fetchNextPage()}>
          {t('customer.restaurant.moreReviews')}
        </Button>
      ) : null}
    </section>
  );
}

function RestaurantSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-6">
      <Skeleton className="h-40 rounded-xl md:h-56" />
      <Skeleton className="h-10 w-1/2" />
      <Skeleton className="h-6 w-2/3" />
      <MenuSkeleton />
    </div>
  );
}

export function MenuSkeleton() {
  return (
    <div aria-hidden className="grid gap-3 md:grid-cols-2">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-28 rounded-lg" />
      ))}
    </div>
  );
}
