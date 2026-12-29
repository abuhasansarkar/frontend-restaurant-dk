import { isApiError } from '@/lib/api/errors';
import { QueueBusyError } from './outbox';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import type { Translate } from '@/i18n/translate';

/** Copy for an error from a /delivery endpoint (falls back to the merchant catalogue). */
export function driverErrorMessage(t: Translate, error: unknown): string {
  if (error instanceof QueueBusyError) return t('driver.offline.busy');
  if (isApiError(error) && error.code === 'ASSIGNMENT_STATE_CONFLICT') return t('driver.errors.changed');
  if (isApiError(error) && error.code === 'DELIVERY_PIN_INVALID')
    return t('driver.pin.wrong', { left: Number((error.problem as { attemptsLeft?: number }).attemptsLeft ?? 0) });
  return merchantErrorMessage(t, error, {
    DELIVERY_PIN_LOCKED: 'driver.pin.locked',
    ID_CHECK_REQUIRED: 'driver.age.required',
    ORDER_NOT_READY: 'driver.errors.notReady',
    ACTIVE_TASKS: 'driver.errors.activeTasks',
    COLLECTION_REQUIRED: 'driver.errors.collectionRequired',
  });
}
