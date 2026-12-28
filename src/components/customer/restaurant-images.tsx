'use client';

import type { Schemas } from '@/lib/api/client';
import { cn } from '@/lib/cn';
import { ApiImage } from '@/lib/customer/api-image';
import { usePlatformImages } from '@/lib/customer/platform';

type Image = Schemas['Image'];

/** The restaurant's logo; without one (or when its file is missing) the first letter of its name. */
export function RestaurantLogo({
  logo,
  name,
  size = 'thumb',
  loading,
  className,
}: {
  logo: Image | null | undefined;
  name: string;
  size?: 'thumb' | 'card';
  loading?: 'lazy' | 'eager';
  /** The letter's text size, for the box it stands in. */
  className?: string;
}) {
  return (
    <ApiImage
      image={logo}
      size={size}
      alt=""
      loading={loading}
      className="size-full"
      fallback={
        <span aria-hidden className={cn('flex size-full items-center justify-center bg-brand-50 text-body-lg font-bold text-brand-800', className)}>
          {name.trim().charAt(0).toUpperCase()}
        </span>
      }
    />
  );
}

/** The restaurant's cover; without one the default super admins chose, if any. */
export function RestaurantCover({
  cover,
  size = 'card',
  loading,
  className,
}: {
  cover: Image | null | undefined;
  size?: 'card' | 'full';
  loading?: 'lazy' | 'eager';
  className?: string;
}) {
  const standard = usePlatformImages().data?.restaurant_cover;
  const shared = { size, loading, className, alt: '' };
  return <ApiImage image={cover} {...shared} fallback={<ApiImage image={standard} {...shared} />} />;
}
