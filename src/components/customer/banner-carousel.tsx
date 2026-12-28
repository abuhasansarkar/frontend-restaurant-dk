'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { ApiImage } from '@/lib/customer/api-image';
import { useBanners } from '@/lib/customer/platform';
import { useLocale, useT } from '@/i18n/client';

/**
 * C01 home banners: up to 5, two or three per view on wider screens, swipe or arrow buttons, never auto-advancing (WCAG 2.2.2). Internal
 * links stay in the app; external ones open normally. Nothing is rendered without banners.
 */
export function BannerCarousel({ city }: { city: string | undefined }) {
  const t = useT();
  const locale = useLocale();
  const banners = useBanners(city);
  const track = useRef<HTMLUListElement>(null);
  const items = banners.data ?? [];
  if (!items.length) return null;

  const scroll = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  return (
    <section aria-roledescription={t('customer.banners.carousel')} aria-label={t('customer.banners.label')} className="relative">
      <ul ref={track} className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-1 [scrollbar-width:none]">
        {items.map((b, i) => {
          const title = (locale === 'en' && b.titleEn) || b.title;
          const content = (
            <>
              <ApiImage
                image={b.image}
                size="full"
                alt=""
                loading={i === 0 ? 'eager' : 'lazy'}
                className="absolute inset-0 size-full"
                fallback={
                  b.image ? null : (
                    // An external image: a plain URL without variants.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={b.imageUrl} alt="" loading={i === 0 ? 'eager' : 'lazy'} className="absolute inset-0 size-full object-cover" />
                  )
                }
              />
              <span className="absolute inset-0 bg-linear-to-t from-ink-900/80 via-ink-900/30 to-transparent" aria-hidden />
              <span className="relative mt-auto p-4 text-body-lg font-bold text-white md:text-h3">{title}</span>
            </>
          );
          const cls =
            'relative flex aspect-[16/9] w-full overflow-hidden rounded-xl bg-ink-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600';
          return (
            <li
              key={b.id}
              aria-roledescription={t('customer.banners.slide')}
              aria-label={t('customer.banners.position', { n: i + 1, total: items.length })}
              className="w-[85%] shrink-0 snap-start sm:w-[calc((100%-1rem)/2)] xl:w-[calc((100%-2rem)/3)]"
            >
              {b.linkUrl ? (
                b.linkUrl.startsWith('/') ? (
                  <Link href={b.linkUrl} className={cls}>
                    {content}
                  </Link>
                ) : (
                  <a href={b.linkUrl} className={cls} rel="noopener">
                    {content}
                  </a>
                )
              ) : (
                <div className={cls}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      {/* Two fit side by side from `sm`, three from `xl`: arrows only when there is more to see. */}
      {items.length > 2 ? (
        <>
          <IconButton
            variant="secondary"
            label={t('customer.banners.previous')}
            onClick={() => scroll(-1)}
            className={cn('absolute top-1/2 -left-3 hidden -translate-y-1/2 rounded-full shadow-e2 sm:inline-flex', items.length === 3 && 'xl:hidden')}
          >
            <ChevronLeft aria-hidden />
          </IconButton>
          <IconButton
            variant="secondary"
            label={t('customer.banners.next')}
            onClick={() => scroll(1)}
            className={cn('absolute top-1/2 -right-3 hidden -translate-y-1/2 rounded-full shadow-e2 sm:inline-flex', items.length === 3 && 'xl:hidden')}
          >
            <ChevronRight aria-hidden />
          </IconButton>
        </>
      ) : null}
    </section>
  );
}
