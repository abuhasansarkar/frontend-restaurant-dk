'use client';

// Media come from the API object store in several formats, so a plain <picture> is used instead of next/image.
import { useState, type ReactNode } from 'react';
import type { Schemas } from '@/lib/api/client';
import { cn } from '@/lib/cn';

type ApiImageData = Schemas['Image'];
type Variant = { width: number; height: number; webp: string; avif: string; jpeg?: string };
type Size = 'thumb' | 'card' | 'full';

const ORDER: Size[] = ['thumb', 'card', 'full'];

/** Best available variant at or above the requested size (some uploads lack small variants). */
function pick(image: ApiImageData, size: Size): Variant | undefined {
  const all = image as unknown as Partial<Record<Size, Variant>>;
  const from = ORDER.indexOf(size);
  for (const s of [...ORDER.slice(from), ...ORDER.slice(0, from).reverse()]) if (all[s]) return all[s];
  return undefined;
}

/** A single WebP URL for an API image (for places that store a plain URL, e.g. recently viewed). */
export function imageUrl(image: ApiImageData | null | undefined, size: Size = 'thumb'): string | null {
  return (image && pick(image, size)?.webp) ?? null;
}

/** `<picture>` with AVIF → WebP → JPEG for an API image; `fallback` (or nothing) without one. */
export function ApiImage({
  image,
  size = 'card',
  alt,
  className,
  loading = 'lazy',
  fallback = null,
}: {
  image: ApiImageData | null | undefined;
  size?: Size;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  fallback?: ReactNode;
}) {
  const variant = image ? pick(image, size) : undefined;
  const [failed, setFailed] = useState<string | null>(null);
  // A missing object (404) would show the browser's broken-image icon; show the placeholder instead.
  if (!variant || failed === variant.webp) return fallback;
  return (
    <picture>
      <source srcSet={variant.avif} type="image/avif" />
      <source srcSet={variant.webp} type="image/webp" />
      <img
        src={variant.jpeg ?? variant.webp}
        alt={alt}
        width={variant.width}
        height={variant.height}
        loading={loading}
        decoding="async"
        onError={() => setFailed(variant.webp)}
        className={cn('object-cover', className)}
      />
    </picture>
  );
}
