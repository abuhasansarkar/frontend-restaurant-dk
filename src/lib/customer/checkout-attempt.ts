import { api } from '@/lib/api/client';

export type Attempt = { key: string; fingerprint: string; started: number };
const storageKey = 'rdk:pending-checkout';
export function readAttempt(): Attempt | null {
  try {
    const a = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as Attempt | null;
    return a && typeof a.key === 'string' && typeof a.fingerprint === 'string' && Date.now() - a.started < 86400000 ? a : null;
  } catch {
    return null;
  }
}
export function clearAttempt(key: string) {
  try {
    if (readAttempt()?.key === key) sessionStorage.removeItem(storageKey);
  } catch {
    /* Tab storage is optional. */
  }
}
export async function prepareAttempt(input: unknown, previous: Attempt | null) {
  // Never persist the contact details, address or cart contents.
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(input)));
  const fingerprint = Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');
  if (previous?.fingerprint === fingerprint) return previous;
  const next = { key: crypto.randomUUID(), fingerprint, started: Date.now() };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    /* Keep the in-memory copy. */
  }
  return next;
}
export async function recoverAttempt(key: string) {
  const { data } = await api.GET('/api/v1/checkouts/recover', { params: { header: { 'idempotency-key': key } } });
  return data?.checkoutId ?? null;
}
