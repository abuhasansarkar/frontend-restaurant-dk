'use client';

import { useQuery, type QueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import type { MessageKey } from '@/i18n/translate';

export type MyApplication = Schemas['MyMerchantApplication'];
export type CvrCompany = Schemas['CvrCompany'];

/** Backend config/onboarding.ts: the terms text below must match this version. */
export const MERCHANT_TERMS_VERSION = '2026-12-v1';
/** D7: days without a verified terminal before the restaurants are paused. */
export const POS_GRACE_DAYS = 30;
/** Backend config/onboarding.ts POS_PROVIDERS.default. */
export const SERIAL_PATTERN = /^[A-Z0-9][A-Z0-9-]{5,39}$/;

const WEIGHTS = [2, 7, 6, 5, 4, 3, 2, 1];
/** 8 digits, no leading zero, modulus 11 (like the backend). */
export function normalizeCvr(input: string): string | null {
  const cvr = input.replace(/\s/g, '');
  if (!/^[1-9]\d{7}$/.test(cvr)) return null;
  const sum = [...cvr].reduce((acc, d, i) => acc + Number(d) * WEIGHTS[i]!, 0);
  return sum % 11 === 0 ? cvr : null;
}

export const applicationKey = ['merchant', 'application'] as const;

/** The signed-in person's latest application; `null` when they have none (404). */
export function useMyApplication(enabled = true) {
  return useQuery({
    queryKey: applicationKey,
    enabled,
    queryFn: async (): Promise<MyApplication | null> => {
      try {
        return (await api.GET('/api/v1/merchant/applications/me')).data!;
      } catch (e) {
        if (isApiError(e) && e.status === 404) return null;
        throw e;
      }
    },
  });
}

/** `'unavailable'` when the register can't be reached: the form asks for the details by hand. */
export async function lookupCvr(cvr: string): Promise<CvrCompany | 'unavailable'> {
  try {
    return (await api.GET('/api/v1/merchant/cvr-lookup/{cvr}', { params: { path: { cvr } } })).data!;
  } catch (e) {
    if (isApiError(e) && e.code === 'CVR_UNAVAILABLE') return 'unavailable';
    throw e;
  }
}

export type ApplyInput = {
  cvr: string;
  /** The details below are typed by the applicant instead of taken from the CVR register. */
  manual?: boolean;
  legalName?: string;
  address?: { street: string; postcode: string; city: string };
  companyPhone: string;
  contactEmail?: string;
  pos: { serialNo: string; invoiceNo: string };
  bankAccount?: { regNo: string; accountNo: string };
};

export async function submitApplication(input: ApplyInput) {
  return (await api.POST('/api/v1/merchant/applications', { body: { ...input, termsVersion: MERCHANT_TERMS_VERSION } })).data!;
}

export async function createRestaurant(name: string) {
  return (await api.POST('/api/v1/merchant/restaurants', { body: { name } })).data!;
}

export function useGoLiveCheck(rid: string) {
  return useQuery({
    queryKey: ['merchant', rid, 'go-live-check'],
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/go-live-check', { params: { path: { restaurantId: rid } } })).data!,
  });
}

export async function goLive(rid: string) {
  return (await api.POST('/api/v1/merchant/restaurants/{restaurantId}/go-live', { params: { path: { restaurantId: rid } } })).data!;
}

export function refreshOnboarding(queryClient: QueryClient, rid?: string) {
  void queryClient.invalidateQueries({ queryKey: applicationKey });
  if (rid) {
    void queryClient.invalidateQueries({ queryKey: ['merchant', rid] });
  }
}

/**
 * The go-live checklist, in the order an owner works through it. Each blocker code of
 * `GET …/go-live-check` belongs to one row; `href` (relative to `/merchant/[rid]`) is where to fix it.
 */
export type CheckRow = { id: string; label: MessageKey; codes: string[]; href: string | null; action: MessageKey | null };
export const CHECKLIST: CheckRow[] = [
  { id: 'merchant', label: 'merchant.golive.checks.merchant', codes: ['MERCHANT_NOT_VERIFIED', 'RESTAURANT_SUSPENDED'], href: null, action: null },
  { id: 'profile', label: 'merchant.golive.checks.profile', codes: ['NO_ADDRESS', 'NO_LOGO'], href: '/settings/profile', action: 'merchant.golive.edit' },
  { id: 'hours', label: 'merchant.golive.checks.hours', codes: ['NO_OPENING_HOURS'], href: '/settings/hours', action: 'merchant.golive.edit' },
  {
    id: 'service',
    label: 'merchant.golive.checks.service',
    codes: ['NO_SERVICE_ENABLED', 'NO_DELIVERY_ZONE_OR_PICKUP'],
    href: '/settings/pickup',
    action: 'merchant.golive.edit',
  },
  { id: 'menu', label: 'merchant.golive.checks.menu', codes: ['NO_MENU_ITEMS'], href: '/menu', action: 'merchant.golive.add' },
  { id: 'pos', label: 'merchant.golive.checks.pos', codes: ['NO_VERIFIED_POS'], href: '/settings/devices', action: 'merchant.golive.open' },
];

/** Blockers no row knows (a newer backend): shown as their own rows so nothing is hidden. */
export const unknownBlockers = (blockers: string[]) => blockers.filter((b) => !CHECKLIST.some((r) => r.codes.includes(b)));
