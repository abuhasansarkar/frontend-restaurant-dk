'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import { MERCHANT_ME_KEY } from '@/components/shell/merchant-area';

export type RestaurantStaff = Schemas['RestaurantStaff'];
export type StaffMember = RestaurantStaff['members'][number];
export type StaffInvite = Schemas['StaffInvite'];
export type KitchenDevice = RestaurantStaff['devices'][number];
export type PosDevice = Schemas['PosDevice'];
export type StaffRole = StaffMember['rolesHere'][number];
export type RoleGrant = { restaurantId: string; role: StaffRole };

export const STAFF_ROLES: StaffRole[] = ['manager', 'cashier', 'kitchen', 'driver'];
/** Backend config/staff.ts. */
export const INVITE_TTL_HOURS = 72;

export const staffKey = (rid: string) => ['merchant', rid, 'staff'] as const;
const posKey = ['merchant', 'pos-devices'] as const;

/** Members, pending invites and kitchen screens of one restaurant. */
export function useStaff(rid: string, options: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: staffKey(rid),
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/staff', { params: { path: { restaurantId: rid } } })).data!,
    refetchInterval: options.poll ? 3000 : false,
  });
}

/** The viewer's merchant access (cached by the merchant area): restaurants, roles and owner flag. */
export function useMerchantMe() {
  return useQuery({ queryKey: MERCHANT_ME_KEY, queryFn: async () => (await api.GET('/api/v1/merchant/me')).data! });
}

export function usePosDevices(enabled: boolean) {
  return useQuery({
    queryKey: posKey,
    enabled,
    queryFn: async () => (await api.GET('/api/v1/merchant/pos-devices')).data!.items,
  });
}

export function useStaffActions(rid: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['merchant', rid, 'staff'] });
  const m = (membershipId: string) => ({ params: { path: { membershipId } } });
  const inv = (inviteId: string) => ({ params: { path: { inviteId } } });
  const dev = (deviceId: string) => ({ params: { path: { restaurantId: rid, deviceId } } });
  return {
    async invite(body: { email?: string; phone?: string; firstName?: string; locale: 'da' | 'en'; roles: RoleGrant[] }) {
      await api.POST('/api/v1/merchant/staff/invites', { body });
      await refresh();
    },
    async resend(inviteId: string) {
      await api.POST('/api/v1/merchant/staff/invites/{inviteId}/resend', inv(inviteId));
      await refresh();
    },
    async revoke(inviteId: string) {
      await api.DELETE('/api/v1/merchant/staff/invites/{inviteId}', inv(inviteId));
      await refresh();
    },
    async setRoles(membershipId: string, roles: RoleGrant[]) {
      await api.PATCH('/api/v1/merchant/staff/{membershipId}/roles', { ...m(membershipId), body: { roles } });
      await refresh();
    },
    async deactivate(membershipId: string) {
      await api.POST('/api/v1/merchant/staff/{membershipId}/deactivate', m(membershipId));
      await refresh();
    },
    async reactivate(membershipId: string) {
      await api.POST('/api/v1/merchant/staff/{membershipId}/reactivate', m(membershipId));
      await refresh();
    },
    async createDevice(name: string) {
      const data = (await api.POST('/api/v1/merchant/restaurants/{restaurantId}/devices', { params: { path: { restaurantId: rid } } as never, body: { name } }))
        .data!;
      await refresh();
      return { deviceId: data.device.id, name: data.device.name, code: data.pairingCode, expiresAt: data.expiresAt };
    },
    async pairingCode(deviceId: string) {
      const data = (await api.POST('/api/v1/merchant/restaurants/{restaurantId}/devices/{deviceId}/pairing-code', dev(deviceId))).data!;
      await refresh();
      return { code: data.pairingCode, expiresAt: data.expiresAt };
    },
    async revokeDevice(deviceId: string) {
      await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/devices/{deviceId}', dev(deviceId));
      await refresh();
    },
    async claimPos(body: { serialNo: string; invoiceNo: string }) {
      await api.POST('/api/v1/merchant/pos-devices', { body });
      await queryClient.invalidateQueries({ queryKey: posKey });
    },
    async renameDevice(deviceId: string, name: string) {
      await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/devices/{deviceId}', { ...dev(deviceId), body: { name } });
      await refresh();
    },
    /** Owner only: route the vendor's transactions for this terminal to this restaurant (F24). */
    async connectPos(posDeviceId: string, body: { terminalId: string; credentials?: Record<string, string> }) {
      await api.POST('/api/v1/merchant/pos-devices/{posDeviceId}/connect', { params: { path: { posDeviceId } }, body: { ...body, restaurantId: rid } });
      await queryClient.invalidateQueries({ queryKey: posKey });
    },
  };
}

/** "ABCD2345" → "ABCD-2345" (as the pairing screen accepts it). */
export const formatPairingCode = (code: string) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

export const memberName = (m: Pick<StaffMember, 'firstName' | 'lastName' | 'email' | 'phone'>) =>
  [m.firstName, m.lastName].filter(Boolean).join(' ') || m.email || m.phone || '—';
