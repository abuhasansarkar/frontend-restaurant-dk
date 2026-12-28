'use client';

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { useSession, type AdminRole } from '@/lib/auth/session';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import type { MerchantOrder } from '@/lib/merchant/orders';
import type { MessageKey, Translate } from '@/i18n/translate';

/*
 * Admin console data (09/10). Many admin responses are untyped in the OpenAPI document
 * (`[k]: any`), so their shapes are written out here from backend/src/views/admin.view.ts,
 * onboarding.view.ts and services/admin-ops.service.ts.
 */

// ---- Permissions (backend config/permissions.ts) -----------------------------------------------

const ALL: readonly AdminRole[] = ['super', 'support', 'sales'];
const SUPPORT: readonly AdminRole[] = ['super', 'support'];
const SALES: readonly AdminRole[] = ['super', 'sales'];
const SUPER: readonly AdminRole[] = ['super'];

export const ADMIN_PERMISSIONS = {
  'admin.dashboard.read': ALL,
  'admin.merchant.read': ALL,
  'admin.merchant.review': SALES,
  'admin.merchant.suspend': SUPER,
  'admin.order.read': SUPPORT,
  'admin.order.cancel': SUPPORT,
  'admin.customer.read': SUPPORT,
  'admin.customer.block': SUPPORT,
  'admin.complaint.manage': SUPPORT,
  'admin.catalog.write': SUPER,
  'admin.settings.write': SUPER,
  'admin.user.manage': SUPER,
  'admin.audit.read': SUPPORT,
  'admin.support.session': SUPPORT,
  'admin.review.moderate': SUPPORT,
  'admin.payment.refund': SUPPORT,
  'admin.payment.read': SUPPORT,
  'admin.statement.read': SUPER,
  'admin.export.dac7': SUPER,
  'admin.outbox.replay': SUPER,
} as const satisfies Record<string, readonly AdminRole[]>;
export type AdminPermission = keyof typeof ADMIN_PERMISSIONS;

/** The signed-in admin. Only used inside `AdminArea`, where the session has `admin`. */
export function useAdmin() {
  const session = useSession().data;
  const role: AdminRole = session?.admin?.role ?? 'sales';
  return {
    role,
    userId: session?.user.id ?? '',
    isSuper: role === 'super',
    can: (p: AdminPermission) => (ADMIN_PERMISSIONS[p] as readonly AdminRole[]).includes(role),
  };
}

/** Backend config/admin.ts: every admin write needs a reason. */
export const ADMIN_REASON = { min: 10, max: 500 } as const;
export const ADMIN_PAGE_SIZE = 50;
export const COMPLAINT_SUBJECT_MAX = 200;
export const COMPLAINT_MESSAGE_MAX = 2000;
export const COMPLAINT_CATEGORIES = ['missing_item', 'wrong_order', 'late', 'quality', 'payment', 'driver', 'restaurant', 'other'] as const;
export const COMPLAINT_STATUSES = ['open', 'in_progress', 'resolved'] as const;

const ADMIN_CODES: Record<string, MessageKey> = {
  NOT_A_CUSTOMER: 'admin.errors.NOT_A_CUSTOMER',
  ALREADY_BLOCKED: 'admin.errors.ALREADY_BLOCKED',
  NOT_BLOCKED: 'admin.errors.NOT_BLOCKED',
  VERSION_CONFLICT: 'admin.errors.VERSION_CONFLICT',
  TOTP_REQUIRED: 'admin.errors.TOTP_REQUIRED',
  TOTP_INVALID: 'admin.errors.TOTP_INVALID',
};

/** One sentence for a failed admin call. */
export function adminErrorMessage(t: Translate, error: unknown, extra: Partial<Record<string, MessageKey>> = {}): string {
  if (isApiError(error) && error.status === 403 && !extra[error.code]) return t('admin.errors.FORBIDDEN');
  return merchantErrorMessage(t, error, { ...ADMIN_CODES, ...extra });
}

// ---- Shapes ----------------------------------------------------------------------------------

export type Metrics = Awaited<ReturnType<typeof fetchMetrics>>;

export interface Address {
  street: string | null;
  postcode: string | null;
  city: string | null;
}

export interface AdminMerchant {
  id: string;
  legalName: string;
  cvr: string;
  cvrVerified: boolean;
  status: string;
  address: Address;
  createdAt: string;
  restaurants?: number;
}

export interface AdminPosDevice {
  id: string;
  restaurantId: string | null;
  provider: string;
  serialNo: string;
  terminalId: string | null;
  status: string;
  matchResult: string | null;
  statusReason: string | null;
  verifiedAt: string | null;
}

export interface AdminMerchantDetail extends Omit<AdminMerchant, 'restaurants'> {
  restaurants: { id: string; name: string; slug: string; status: string; createdAt: string }[];
  members: {
    membershipId: string;
    userId: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    kind: string;
    isOwner: boolean;
    status: string;
    roles: { restaurantId: string; role: string }[];
  }[];
  posDevices: AdminPosDevice[];
}

export interface AdminRestaurantRow {
  id: string;
  name: string;
  slug: string;
  status: string;
  city: string | null;
  createdAt: string;
  merchant: { id: string; legalName: string; cvr: string; status: string };
}

export interface AdminRestaurantDetail {
  restaurant: {
    id: string;
    merchantId: string;
    name: string;
    slug: string;
    status: string;
    phone: string | null;
    address: Address;
    deliveryEnabled: boolean;
    pickupEnabled: boolean;
    currentPrepMinutes: number;
    pausedUntil: string | null;
    pauseReason: string | null;
    createdAt: string;
  };
  merchant: { id: string; legalName: string; cvr: string; status: string };
  orders: { today: number; last30Days: number; completed30Days: number; lost30Days: number; waitingNow: number };
  menuItems: number;
  activeZones: number;
  openComplaints: number;
  activeSupportSessions: { id: string; adminUserId: string; reason: string; startedAt: string; expiresAt: string }[];
}

export interface CheckoutRow {
  id: string;
  createdAt: string;
  totalOre: number;
  contact: { name: string; phone: string };
  customerId: string | null;
  orders: { id: string; orderNumber: string; status: string; restaurant: string }[];
}

export type AdminOrder = MerchantOrder & {
  restaurantId: string;
  /** Not in the OpenAPI type, but sent by the admin checkout view. */
  restaurant?: { id: string; name: string; slug: string };
  assignments: { id: string; driverUserId: string | null; status: string; assignedAt: string | null; failReason: string | null }[];
  transactions: { id: string; type: string; amountOre: number; terminalRef: string | null; createdAt: string }[];
  refunds: { id: string; amountOre: number; reason: string; recordedBy: string | null; createdAt: string }[];
};

export interface TimelineEvent {
  at: string;
  kind: 'order_status' | 'delivery_status' | 'payment' | 'notification' | 'audit' | 'complaint';
  orderId: string | null;
  from?: string | null;
  to?: string;
  actorRole?: string;
  reason?: string | null;
  type?: string;
  amountOre?: number;
  template?: string;
  channel?: string;
  status?: string;
  error?: string | null;
  action?: string;
  complaintId?: string;
  subject?: string;
}

export interface CheckoutDetail {
  id: string;
  createdAt: string;
  totalOre: number;
  contact: { name: string; phone: string; email?: string | null };
  locale: string;
  customer: { id: string; name: string | null; email: string | null; phone: string | null; status: string } | null;
  orders: AdminOrder[];
  timeline: TimelineEvent[];
}

export interface CustomerRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  orders: number;
  createdAt: string;
}

export interface CustomerDetail {
  id: string;
  name: string | null;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  locale: string;
  status: string;
  phoneBlocked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  orders: { total: number; completed: number; lost: number; spentOre: number };
  recentCheckouts: { id: string; createdAt: string; totalOre: number; orders: { orderNumber: string; status: string; restaurant: string }[] }[];
  complaints: { id: string; subject: string; status: string; createdAt: string }[];
}

export type Complaint = Schemas['Complaint'];
export type AdminReview = NonNullable<Awaited<ReturnType<typeof fetchReviews>>>['items'][number];
export type SupportSession = Schemas['SupportSession'];
export type AdminUser = NonNullable<Awaited<ReturnType<typeof fetchAdminUsers>>>[number];
export type AppSetting = Schemas['AppSetting'];
export type OutboxEvent = Schemas['OutboxEvent'];
export type AuditEntry = Schemas['AuditEntry'];
export type AdminInvite = Schemas['AdminInvite'];
export type PlatformTerminal = Schemas['AdminPosDevice'];
export type PaymentSessionRow = Schemas['AdminPaymentSession'];
export type PaymentAccountRow = Schemas['AdminPaymentAccount'];
export type StatementRow = Schemas['AdminStatement'];
export const COMPLAINT_SOURCES = ['support', 'customer'] as const;

export interface ApplicationRow {
  id: string;
  status: string;
  submittedAt: string;
  merchant: { id: string; legalName: string; cvr: string };
  checklist: Checklist;
}

export interface Checklist {
  cvrVerified: boolean;
  cvrActive: boolean | null;
  companyName: string;
  /** The applicant typed the company details; missing on older applications. */
  enteredManually?: boolean;
  register?: { result: 'found' | 'not_found' | 'unavailable'; name: string | null };
  posMatches: { posDeviceId: string; serialNo: string; matchResult: string }[];
}

export interface ApplicationDetail {
  id: string;
  status: string;
  submittedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reason: string | null;
  checklist: Checklist;
  merchant: {
    id: string;
    legalName: string;
    cvr: string;
    status: string;
    cvrVerified: boolean;
    companyType: string | null;
    address: Address;
    companyPhone: string | null;
    contactEmail: string | null;
    bankAccountProvided: boolean;
    posGraceStartedAt: string | null;
    verifiedAt: string | null;
  };
  applicant: { id: string; name: string; email: string | null; phone: string | null };
  posDevices: {
    id: string;
    provider: string;
    serialNo: string;
    status: string;
    invoiceNo: string | null;
    matchAtClaim: string;
    currentMatch: string;
    statusReason: string | null;
    createdAt: string;
  }[];
  terms: { version: string; acceptedAt: string } | null;
}

export interface SoldTerminalReport {
  dryRun: boolean;
  totals: { rows: number; created: number; updated: number; unchanged: number; errors: number };
  errors: { line: number; message: string }[];
  changes: {
    line: number;
    serialNo: string;
    change: 'created' | 'updated';
    before: { invoiceNo: string; soldToCvr: string | null; soldAt: string | null } | null;
    after: { invoiceNo: string; soldToCvr: string | null; soldAt: string | null };
  }[];
  batchId: string | null;
}

export interface Cuisine {
  code: string;
  nameDa: string;
  nameEn: string;
  sort: number;
  restaurants?: number;
  image: Schemas['Image'];
}

export interface Banner {
  id: string;
  titleDa: string;
  titleEn: string | null;
  /** null for an image hosted elsewhere. */
  image: Schemas['Image'];
  imageUrl: string;
  linkUrl: string | null;
  startsAt: string;
  endsAt: string | null;
  cities: string[];
  active: boolean;
  sort: number;
}

export interface ServiceArea {
  id: string;
  name: string;
  postcodes: string[];
  active: boolean;
  updatedAt: string;
}

// ---- Keys and queries ------------------------------------------------------------------------

export const adminKeys = {
  metrics: ['admin', 'metrics'] as const,
  search: (q: string) => ['admin', 'search', q] as const,
  merchants: ['admin', 'merchants'] as const,
  merchant: (id: string) => ['admin', 'merchants', id] as const,
  restaurants: ['admin', 'restaurants'] as const,
  restaurant: (id: string) => ['admin', 'restaurants', id] as const,
  checkouts: ['admin', 'checkouts'] as const,
  checkout: (id: string) => ['admin', 'checkouts', id] as const,
  customers: ['admin', 'customers'] as const,
  customer: (id: string) => ['admin', 'customers', id] as const,
  complaints: ['admin', 'complaints'] as const,
  complaint: (id: string) => ['admin', 'complaints', id] as const,
  applications: ['admin', 'applications'] as const,
  application: (id: string) => ['admin', 'applications', id] as const,
  reviews: ['admin', 'reviews'] as const,
  cuisines: ['admin', 'cuisines'] as const,
  banners: ['admin', 'banners'] as const,
  platformImages: ['admin', 'platform-images'] as const,
  serviceAreas: ['admin', 'service-areas'] as const,
  supportSessions: ['admin', 'support-sessions'] as const,
  adminUsers: ['admin', 'admin-users'] as const,
  settings: ['admin', 'settings'] as const,
  templates: ['admin', 'templates'] as const,
  template: (key: string, channel: string, locale: string) => ['admin', 'templates', key, channel, locale] as const,
  audit: ['admin', 'audit'] as const,
  outbox: ['admin', 'outbox'] as const,
  adminInvites: ['admin', 'admin-invites'] as const,
  terminals: ['admin', 'terminals'] as const,
  paymentSessions: ['admin', 'payment-sessions'] as const,
  paymentAccounts: ['admin', 'payment-accounts'] as const,
  statements: ['admin', 'statements'] as const,
};

async function fetchMetrics() {
  return (await api.GET('/api/v1/admin/metrics/live')).data!;
}

/** AD01: refreshed every 30 s while the dashboard is open. */
export function useMetrics() {
  return useQuery({ queryKey: adminKeys.metrics, queryFn: fetchMetrics, refetchInterval: 30_000 });
}

export function useAdminSearch(q: string) {
  return useQuery({
    queryKey: adminKeys.search(q),
    enabled: q.trim().length >= 2,
    queryFn: async () => (await api.GET('/api/v1/admin/search', { params: { query: { q: q.trim() } } })).data!,
  });
}

/** Lists paged by 50 on the server (`page`), with optional `q` (≥ 2 characters) and status. */
function paged<T>(key: readonly unknown[], fetcher: () => Promise<{ items?: unknown[] } | undefined>) {
  return { queryKey: key, queryFn: async () => ((await fetcher())?.items ?? []) as T[], placeholderData: keepPreviousData };
}
const clean = (q: string) => (q.trim().length >= 2 ? q.trim() : undefined);

export function useMerchants(q: string, status: string, page: number) {
  return useQuery(
    paged<AdminMerchant>(
      [...adminKeys.merchants, { q: clean(q), status, page }],
      async () => (await api.GET('/api/v1/admin/merchants', { params: { query: { q: clean(q), status: (status || undefined) as never, page } } })).data,
    ),
  );
}

export function useMerchantDetail(id: string) {
  return useQuery({
    queryKey: adminKeys.merchant(id),
    queryFn: async () => (await api.GET('/api/v1/admin/merchants/{id}', { params: { path: { id } } })).data as unknown as AdminMerchantDetail,
  });
}

export function useRestaurants(q: string, status: string, page: number) {
  return useQuery(
    paged<AdminRestaurantRow>(
      [...adminKeys.restaurants, { q: clean(q), status, page }],
      async () => (await api.GET('/api/v1/admin/restaurants', { params: { query: { q: clean(q), status: (status || undefined) as never, page } } })).data,
    ),
  );
}

export function useRestaurantDetail(id: string) {
  return useQuery({
    queryKey: adminKeys.restaurant(id),
    enabled: !!id,
    queryFn: async () => (await api.GET('/api/v1/admin/restaurants/{id}', { params: { path: { id } } })).data as unknown as AdminRestaurantDetail,
  });
}

export const CHECKOUT_STATES = ['all', 'open', 'done', 'cancelled'] as const;
export type CheckoutState = (typeof CHECKOUT_STATES)[number];
export type CheckoutFilters = { state: CheckoutState; from: string; to: string };

export function useCheckouts(q: string, page: number, filters: CheckoutFilters = { state: 'all', from: '', to: '' }) {
  const query = {
    q: clean(q),
    page,
    state: filters.state === 'all' ? undefined : filters.state,
    from: filters.from || undefined,
    to: filters.to || undefined,
  };
  return useQuery(paged<CheckoutRow>([...adminKeys.checkouts, query], async () => (await api.GET('/api/v1/admin/checkouts', { params: { query } })).data));
}

export function useCheckoutDetail(id: string) {
  return useQuery({
    queryKey: adminKeys.checkout(id),
    queryFn: async () => (await api.GET('/api/v1/admin/checkouts/{id}', { params: { path: { id } } })).data as unknown as CheckoutDetail,
  });
}

export function useCustomers(q: string, page: number) {
  return useQuery(
    paged<CustomerRow>(
      [...adminKeys.customers, { q: clean(q), page }],
      async () => (await api.GET('/api/v1/admin/customers', { params: { query: { q: clean(q), page } } })).data,
    ),
  );
}

export function useCustomerDetail(id: string) {
  return useQuery({
    queryKey: adminKeys.customer(id),
    queryFn: async () => (await api.GET('/api/v1/admin/customers/{id}', { params: { path: { id } } })).data as unknown as CustomerDetail,
  });
}

export function useComplaints(filter: { status: string; mine: boolean; page: number; source?: string }) {
  return useQuery(
    paged<Complaint>(
      [...adminKeys.complaints, filter],
      async () =>
        (
          await api.GET('/api/v1/admin/complaints', {
            params: {
              query: {
                status: (filter.status || undefined) as never,
                source: (filter.source || undefined) as never,
                assignedTo: filter.mine ? 'me' : undefined,
                page: filter.page,
              },
            },
          })
        ).data,
    ),
  );
}

export function useComplaint(id: string) {
  return useQuery({
    queryKey: adminKeys.complaint(id),
    queryFn: async () => (await api.GET('/api/v1/admin/complaints/{id}', { params: { path: { id } } })).data as unknown as Complaint,
  });
}

export function useApplications(status: string) {
  return useInfiniteQuery({
    queryKey: [...adminKeys.applications, status],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const data = (
        await api.GET('/api/v1/admin/merchant-applications', {
          params: { query: { status: (status || undefined) as never, limit: 50, ...(pageParam ? { cursor: pageParam } : {}) } },
        })
      ).data!;
      return { items: data.items as unknown as ApplicationRow[], nextCursor: data.nextCursor ?? null };
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useApplication(id: string) {
  return useQuery({
    queryKey: adminKeys.application(id),
    queryFn: async () => (await api.GET('/api/v1/admin/merchant-applications/{id}', { params: { path: { id } } })).data as unknown as ApplicationDetail,
  });
}

async function fetchReviews(status: string, cursor?: string) {
  return (await api.GET('/api/v1/admin/reviews', { params: { query: { status: (status || undefined) as never, ...(cursor ? { cursor } : {}) } } })).data!;
}

export function useAdminReviews(status: string) {
  return useInfiniteQuery({
    queryKey: [...adminKeys.reviews, status],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => fetchReviews(status, pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useCuisines() {
  return useQuery({
    queryKey: adminKeys.cuisines,
    queryFn: async () => ((await api.GET('/api/v1/admin/cuisines')).data as unknown as { items: Cuisine[] }).items,
  });
}

export function useBanners() {
  return useQuery({
    queryKey: adminKeys.banners,
    queryFn: async () => ((await api.GET('/api/v1/admin/banners')).data as unknown as { items: Banner[] }).items,
  });
}

export type PlatformImage = Schemas['PlatformImage'];

export function usePlatformImageSlots() {
  return useQuery({
    queryKey: adminKeys.platformImages,
    queryFn: async () => (await api.GET('/api/v1/admin/platform-images')).data!.items,
  });
}

export function useServiceAreas() {
  return useQuery({
    queryKey: adminKeys.serviceAreas,
    queryFn: async () => ((await api.GET('/api/v1/admin/service-areas')).data as unknown as { items: ServiceArea[] }).items,
  });
}

export function useSupportSessions(filter: { all: boolean; active: boolean; restaurantId?: string }) {
  return useQuery({
    queryKey: [...adminKeys.supportSessions, filter],
    queryFn: async () =>
      (
        await api.GET('/api/v1/admin/support-sessions', {
          params: { query: { all: String(filter.all) as never, active: String(filter.active) as never, restaurantId: filter.restaurantId } },
        })
      ).data!.items,
    refetchInterval: 60_000,
  });
}

async function fetchAdminUsers() {
  return (await api.GET('/api/v1/admin/admin-users')).data!.items;
}

export function useAdminUsers() {
  return useQuery({ queryKey: adminKeys.adminUsers, queryFn: fetchAdminUsers });
}

/** SA02: pending invitations (super). */
export function useAdminInvites() {
  return useQuery({ queryKey: adminKeys.adminInvites, queryFn: async () => (await api.GET('/api/v1/admin/admin-invites')).data!.items });
}

/** Offset-paged lists with a total (AD12, SA08, SA09). */
function totalPaged<T, X = object>(key: readonly unknown[], fetcher: () => Promise<({ items: T[]; total: number } & X) | undefined>) {
  return { queryKey: key, queryFn: async () => (await fetcher())!, placeholderData: keepPreviousData };
}

/** AD12: every merchant's terminals. */
export function usePlatformTerminals(q: string, status: string, page: number) {
  return useQuery(
    totalPaged<PlatformTerminal>(
      [...adminKeys.terminals, { q: clean(q), status, page }],
      async () => (await api.GET('/api/v1/admin/pos-devices', { params: { query: { q: clean(q), status: (status || undefined) as never, page } } })).data,
    ),
  );
}

/** SA08: hosted payment sessions, with the last 24 hours by status. */
export function usePaymentSessions(status: string, page: number) {
  return useQuery(
    totalPaged<PaymentSessionRow, { last24h: Record<string, number> }>(
      [...adminKeys.paymentSessions, { status, page }],
      async () => (await api.GET('/api/v1/admin/payments/sessions', { params: { query: { status: (status || undefined) as never, page } } })).data,
    ),
  );
}

/** SA08: connected payment accounts. */
export function usePaymentAccounts(status: string, page: number) {
  return useQuery(
    totalPaged<PaymentAccountRow>(
      [...adminKeys.paymentAccounts, { status, page }],
      async () => (await api.GET('/api/v1/admin/payments/accounts', { params: { query: { status: (status || undefined) as never, page } } })).data,
    ),
  );
}

/** SA09: every restaurant's monthly statements, with totals for the filter. */
export function useStatements(period: string, page: number) {
  return useQuery(
    totalPaged<StatementRow, { totals: { grossOre: number; refundsOre: number; netOre: number; commissionOre: number; completedOrders: number } }>(
      [...adminKeys.statements, { period, page }],
      async () => (await api.GET('/api/v1/admin/statements', { params: { query: { period: period || undefined, page } } })).data,
    ),
  );
}

export function useSettings() {
  return useQuery({ queryKey: adminKeys.settings, queryFn: async () => (await api.GET('/api/v1/admin/settings')).data!.items });
}

export function useTemplates() {
  return useQuery({ queryKey: adminKeys.templates, queryFn: async () => (await api.GET('/api/v1/admin/notification-templates')).data!.items });
}

export type TemplateKey = Awaited<ReturnType<typeof fetchTemplate>>['key'];
export type Channel = 'email' | 'sms' | 'push' | 'in_app';

async function fetchTemplate(key: string, channel: Channel, locale: 'da' | 'en') {
  return (await api.GET('/api/v1/admin/notification-templates/{key}/{channel}/{locale}', { params: { path: { key, channel, locale } } })).data!;
}

export function useTemplate(key: string, channel: Channel, locale: 'da' | 'en') {
  return useQuery({ queryKey: adminKeys.template(key, channel, locale), queryFn: () => fetchTemplate(key, channel, locale) });
}

export interface AuditFilter {
  from?: string;
  to?: string;
  action?: string;
  entity?: string;
  entityId?: string;
  actor?: string;
  merchantId?: string;
  restaurantId?: string;
}

export function useAuditLog(filter: AuditFilter) {
  return useInfiniteQuery({
    queryKey: [...adminKeys.audit, filter],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      (await api.GET('/api/v1/admin/audit-logs', { params: { query: { ...filter, limit: 50, ...(pageParam ? { cursor: pageParam } : {}) } } })).data!,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useOutbox(status: 'pending' | 'published' | 'dead') {
  return useInfiniteQuery({
    queryKey: [...adminKeys.outbox, status],
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam }) =>
      (await api.GET('/api/v1/admin/outbox', { params: { query: { status, limit: 50, ...(pageParam ? { before: pageParam } : {}) } } })).data!,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
}

/** A short form of a UUID for tables ("01a2…4cd"). */
export const shortId = (id: string | null | undefined) => (id ? `${id.slice(0, 8)}…` : '—');

export const addressLine = (a: { street: string | null; postcode: string | null; city: string | null }) =>
  [a.street, [a.postcode, a.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
