import { CITIES } from '@/content/cities';

/**
 * First path segments of every page under `app/[locale]` (route groups flattened), except the
 * `[city]` catch-all. Kept in sync with the folders by `routes.test.ts`.
 */
export const TOP_LEVEL_SEGMENTS = [
  '404',
  'account',
  'admin',
  'admin-invite',
  'allergens-info',
  'cart',
  'checkout',
  'cookies',
  'delivery',
  'design-system',
  'device',
  'group',
  'help',
  'kitchen',
  'login',
  'merchant',
  'offline',
  'orders',
  'pickup',
  'privacy',
  'r',
  'register',
  'reset',
  'restaurants',
  'search',
  'staff',
  'terms',
  'verify',
] as const;

const KNOWN = new Set<string>([...TOP_LEVEL_SEGMENTS, ...CITIES.map((c) => c.slug)]);

/** True when a locale-free path can match a page: home, a known section or a city landing page. */
export function isKnownPath(path: string): boolean {
  const first = path.split('/')[1] ?? '';
  return first === '' || KNOWN.has(decodeURIComponent(first));
}
