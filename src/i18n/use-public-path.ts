'use client';

import { usePathname } from 'next/navigation';
import { stripLocale } from './config';

/**
 * Locale-free pathname that is the same on server and client. With the Danish rewrite the
 * server sees `/da/cart` while the browser shows `/cart`; both become `/cart` here.
 * Uses `usePathname`, so the calling component must sit inside <Suspense>.
 */
export function usePublicPath(): string {
  return stripLocale(usePathname() ?? '/');
}
