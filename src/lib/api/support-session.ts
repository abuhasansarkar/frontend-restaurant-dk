/**
 * "Act as support" (F21, AD14): an admin works in one restaurant's merchant screens for 30 minutes.
 *
 * The running session is kept per browser tab (`sessionStorage`), so it never leaks into another
 * tab or outlives the tab. While it runs, the API client sends `X-Support-Session: {id}` on that
 * restaurant's merchant routes (`/api/v1/merchant/restaurants/{id}/…`) — and only there.
 */

export const SUPPORT_SESSION_HEADER = 'x-support-session';

/**
 * What an admin may do in a support session: the backend's `SUPPORT_SESSION_PERMISSIONS`
 * (profile, hours, pause, uploads, zones, menu and prices; reading orders, reports and reviews).
 * The API enforces it; this only decides which screens to offer.
 */
export const SUPPORT_PERMISSIONS: readonly string[] = [
  'restaurant.read',
  'restaurant.write',
  'restaurant.hours.write',
  'restaurant.pause',
  'media.upload',
  'zone.write',
  'zone.toggle',
  'menu.read',
  'menu.write',
  'menu.availability.write',
  'order.read',
  'report.read',
  'review.read',
];

export interface SupportMode {
  id: string;
  restaurantId: string;
  restaurantName: string;
  expiresAt: string;
}

const STORAGE_KEY = 'rdk.support.v1';
const CHANGE = 'rdk-support-session';

let cache: { raw: string | null; value: SupportMode | null } = { raw: null, value: null };

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** The running support session in this tab, or null (also once it has expired). */
export function readSupportMode(now = Date.now()): SupportMode | null {
  const raw = storage()?.getItem(STORAGE_KEY) ?? null;
  if (raw !== cache.raw) {
    let value: SupportMode | null = null;
    try {
      value = raw ? (JSON.parse(raw) as SupportMode) : null;
    } catch {
      value = null;
    }
    cache = { raw, value };
  }
  return cache.value && Date.parse(cache.value.expiresAt) > now ? cache.value : null;
}

export function startSupportMode(mode: SupportMode) {
  storage()?.setItem(STORAGE_KEY, JSON.stringify(mode));
  window.dispatchEvent(new Event(CHANGE));
}

export function endSupportMode() {
  const s = storage();
  if (!s?.getItem(STORAGE_KEY)) return;
  s.removeItem(STORAGE_KEY);
  window.dispatchEvent(new Event(CHANGE));
}

export function subscribeSupportMode(onChange: () => void) {
  window.addEventListener(CHANGE, onChange);
  return () => window.removeEventListener(CHANGE, onChange);
}

const MERCHANT_ROUTE = /^\/api\/v1\/merchant\/restaurants\/([0-9a-f-]{36})(\/|$)/i;

/** The header value for a request path, if it is a merchant route of the support session's restaurant. */
export function supportHeaderFor(pathname: string, mode = readSupportMode()): string | null {
  if (!mode) return null;
  const match = MERCHANT_ROUTE.exec(pathname);
  return match && match[1]!.toLowerCase() === mode.restaurantId.toLowerCase() ? mode.id : null;
}
