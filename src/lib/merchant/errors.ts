import { isApiError } from '@/lib/api/errors';
import type { MessageKey, Translate } from '@/i18n/translate';

const KNOWN = [
  'ORDER_STATE_CONFLICT',
  'ORDER_TRANSITION_NOT_ALLOWED',
  'PAYMENT_STATE_CONFLICT',
  'COLLECTION_REQUIRED',
  'REASON_REQUIRED',
  'REFUND_EXCEEDS_PAID',
  'ORDER_NOT_ASSIGNABLE',
  'ORDER_NOT_READY',
  'ORDER_NOT_FAILED',
  'ASSIGNMENT_STATE_CONFLICT',
  'DRIVER_NOT_ON_SHIFT',
  'NOT_FOUND',
  'FORBIDDEN',
] as const;

/** User-facing copy for an error from a merchant endpoint. */
export function merchantErrorMessage(t: Translate, error: unknown, extra: Partial<Record<string, MessageKey>> = {}): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return t('auth.errors.offline');
  if (!isApiError(error)) return t('auth.errors.generic');
  const own = extra[error.code];
  if (own) return t(own);
  const known = KNOWN.find((c) => c === error.code);
  if (known) return t(`merchant.errors.${known}`);
  if (error.status === 403) return t('merchant.errors.FORBIDDEN');
  if (error.status === 409) return t('merchant.errors.ORDER_STATE_CONFLICT');
  if (error.status === 429) return t('auth.errors.rateLimitedNoTime');
  if (error.status >= 500) return t('customer.errors.serviceDown');
  return t('auth.errors.generic');
}
