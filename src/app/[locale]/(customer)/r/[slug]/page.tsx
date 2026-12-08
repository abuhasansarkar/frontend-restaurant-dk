import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RestaurantView } from '@/components/customer/restaurant-view';
import { getLocale, getT } from '@/i18n/server';
import { descriptionOf, nameOf } from '@/lib/customer/localized';
import { jsonLdScript, publicRestaurant, restaurantJsonLd } from '@/lib/customer/seo';
import { languageAlternates } from '@/lib/site';
import { localizePath } from '@/i18n/config';

export async function generateMetadata({ params }: PageProps<'/[locale]/r/[slug]'>): Promise<Metadata> {
  const [{ slug }, t, locale] = await Promise.all([params, getT(), getLocale()]);
  const r = await publicRestaurant(slug).catch(() => undefined);
  if (r === null) return { title: t('customer.restaurant.notFoundTitle'), robots: { index: false } };
  if (!r) return {}; // API down: keep the layout defaults; the page itself shows the error state.
  const path = `/r/${r.slug}`;
  const description =
    descriptionOf(locale, r) ??
    t('customer.restaurant.metaDescription', {
      name: r.name,
      city: r.address?.city ?? (locale === 'en' ? 'Denmark' : 'Danmark'),
      cuisines: r.cuisines.map((c) => nameOf(locale, c)).join(', '),
    });
  const image = r.cover?.full.webp ?? r.logo?.full.webp;
  return {
    title: r.name,
    description,
    alternates: { canonical: localizePath(locale, path), languages: languageAlternates(path) },
    openGraph: { type: 'website', title: r.name, description, url: localizePath(locale, path), images: image ? [image] : undefined },
  };
}

/** schema.org Restaurant markup, rendered on the server so crawlers see it without running the client view. */
async function RestaurantJsonLd({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, locale] = await Promise.all([params, getLocale()]);
  const r = await publicRestaurant(slug).catch(() => null);
  if (!r) return null;
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(restaurantJsonLd(r, locale)) }} />;
}

/** C04 — Restaurant details and menu. Data is fetched in the browser for the chosen address. */
export default function RestaurantPage({ params }: PageProps<'/[locale]/r/[slug]'>) {
  return (
    <>
      <Suspense>
        <RestaurantView />
      </Suspense>
      <Suspense>
        <RestaurantJsonLd params={params} />
      </Suspense>
    </>
  );
}
