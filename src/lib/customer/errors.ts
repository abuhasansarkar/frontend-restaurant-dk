import { isApiError } from '@/lib/api/errors';
import type { MessageKey, Translate } from '@/i18n/translate';

const KNOWN = [
  'CART_RESTAURANT_LIMIT',
  'CART_LINE_LIMIT',
  'CART_QTY_LIMIT',
  'ITEM_NOT_FOUND',
  'ITEM_UNAVAILABLE',
  'MODIFIER_RULE_VIOLATION',
  'COMBO_NOT_FOUND',
  'COMBO_CHOICE_INVALID',
  'SLOT_UNAVAILABLE',
  'NOT_FOUND',
  'CART_EXPIRED',
  'GROUP_ORDER_NOT_FOUND',
  'GROUP_ORDER_LOCKED',
  'GROUP_ORDER_FULL',
  'GROUP_NAME_TAKEN',
  'GROUP_KEY_INVALID',
  'GROUP_WRONG_RESTAURANT',
] as const;

/**
 * User-facing copy for an error from a customer endpoint. `extra` maps codes specific to one
 * screen (e.g. checkout) to their own message keys; anything unknown falls back to a generic line.
 */
export function customerErrorMessage(t: Translate, error: unknown, extra: Partial<Record<string, MessageKey>> = {}): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return t('auth.errors.offline');
  if (!isApiError(error)) return t('auth.errors.generic');
  const values = error.problem as unknown as Record<string, unknown>;
  const n = typeof values.max === 'number' ? values.max : '';
  const own = extra[error.code];
  if (own) return t(own, { n });
  const known = KNOWN.find((c) => c === error.code);
  if (known) return t(`customer.errors.${known}`, { n });
  if (error.status === 429) return t('auth.errors.rateLimitedNoTime');
  if (error.status >= 500) return t('customer.errors.serviceDown');
  return t('auth.errors.generic');
}
