import { isApiError } from '@/lib/api/errors';
import type { Translate } from '@/i18n/translate';

export interface AuthErrorView {
  message: string;
  /** Seconds until the user may try again (429). */
  retryAfter?: number;
  /** The form field the error belongs to, when it is about one field. */
  field?: 'email' | 'password' | 'code';
  /** WRONG_PORTAL: the sign-in page this account belongs on. */
  portal?: 'admin' | 'customer';
}

const PASSWORD_REASONS = ['TOO_SHORT', 'TOO_LONG', 'TOO_COMMON', 'CONTAINS_EMAIL', 'BREACHED'] as const;

/** Turn an API error from an auth endpoint into user-facing copy (no account enumeration). */
export function authErrorView(t: Translate, error: unknown): AuthErrorView {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { message: t('auth.errors.offline') };
  if (!isApiError(error)) return { message: t('auth.errors.generic') };

  const extra = error.problem as unknown as Record<string, unknown>;
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return { message: t('auth.errors.invalidCredentials') };
    case 'ACCOUNT_BLOCKED':
      return { message: t('auth.errors.blocked') };
    case 'WRONG_PORTAL':
      return extra.portal === 'admin'
        ? { message: t('auth.errors.wrongPortalAdmin'), portal: 'admin' }
        : { message: t('auth.errors.wrongPortalCustomer'), portal: 'customer' };
    case 'TOKEN_INVALID':
      return { message: t('auth.errors.tokenInvalid') };
    case 'OTP_INVALID': {
      const left = typeof extra.attemptsLeft === 'number' ? extra.attemptsLeft : undefined;
      return {
        field: 'code',
        message: left !== undefined ? t('auth.errors.otpInvalid', { n: left }) : t('auth.errors.otpInvalidNoCount'),
      };
    }
    case 'OTP_EXPIRED':
      return { field: 'code', message: t('auth.errors.otpExpired') };
    case 'WEAK_PASSWORD': {
      const reason = PASSWORD_REASONS.find((r) => r === extra.reason);
      return { field: 'password', message: reason ? t(`auth.errors.${reason}`) : t('auth.errors.weakPassword') };
    }
    case 'ACCOUNT_DETAILS_REQUIRED':
      return { message: t('auth.errors.accountDetailsRequired') };
    case 'ALREADY_STAFF':
      return { message: t('auth.errors.alreadyStaff') };
    case 'MEMBER_OF_OTHER_MERCHANT':
      return { message: t('auth.errors.memberOfOtherMerchant') };
    case 'ALREADY_ADMIN':
      return { message: t('auth.adminInvite.errors.alreadyAdmin') };
    case 'TOTP_NOT_ENROLLED':
      return { message: t('auth.adminInvite.errors.notEnrolled') };
    case 'ADMIN_IP_NOT_ALLOWED':
      return { message: t('auth.adminInvite.errors.ipNotAllowed') };
    case 'INVITE_NOT_PENDING':
      return { message: t('auth.invite.invalid') };
    case 'PAIRING_CODE_INVALID':
      return { field: 'code', message: t('auth.errors.pairingInvalid') };
    case 'TOTP_INVALID':
      return { field: 'code', message: t('auth.errors.totpInvalid') };
    case 'CHALLENGE_EXPIRED':
      return { message: t('auth.errors.challengeExpired') };
    case 'VALIDATION_FAILED': {
      const first = error.problem.errors?.[0];
      if (first?.path === 'email') return { field: 'email', message: t('auth.errors.emailInvalid') };
      if (first?.path === 'code') return { field: 'code', message: t('auth.errors.codeLength', { n: 6 }) };
      return { message: t('auth.errors.generic') };
    }
  }
  if (error.status === 429) {
    const retryAfter = error.retryAfter ?? (typeof extra.retryAfterSeconds === 'number' ? extra.retryAfterSeconds : undefined);
    return { message: t('auth.errors.rateLimitedNoTime'), retryAfter };
  }
  return { message: t('auth.errors.generic') };
}

/** `0:59` style countdown text. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
