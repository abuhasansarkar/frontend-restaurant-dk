import {
  Activity,
  BadgePercent,
  BarChart3,
  Bike,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Flag,
  History,
  House,
  LayoutDashboard,
  ListOrdered,
  Mail,
  MapPinned,
  MessageSquareWarning,
  Monitor,
  Receipt,
  ScrollText,
  Search,
  Server,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Stamp,
  Star,
  Store,
  Tags,
  TicketPercent,
  Timer,
  Upload,
  User,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import type { MessageKey } from '@/i18n/translate';

/**
 * Navigation per area (docs/frontend-ui-design/03 §3). Items are filtered with the same
 * permission names the backend checks (backend/src/config/permissions.ts); the server
 * still enforces every permission, the menu only hides what a role cannot open.
 */

export type MerchantPermission =
  | 'restaurant.write'
  | 'menu.read'
  | 'order.read'
  | 'order.status.write'
  | 'delivery.manage'
  | 'cash.reconcile'
  | 'coupon.manage'
  | 'report.read'
  | 'review.read'
  | 'terminal.reconcile'
  | 'payment.manage'
  | 'staff.read'
  | 'activity.read'
  | 'merchant.settings.write';

export type AdminRole = 'super' | 'support' | 'sales';

export interface NavItem {
  label: MessageKey;
  /** Path inside the area, e.g. `/orders` (merchant) or `/admin/orders`. `''` is the area root. */
  href: string;
  icon: LucideIcon;
  /** Opens outside the shell (e.g. the kitchen display). */
  external?: boolean;
  permission?: MerchantPermission;
  roles?: readonly AdminRole[];
}

export interface NavGroup {
  label?: MessageKey;
  items: NavItem[];
}

export const MERCHANT_NAV: NavGroup[] = [
  { items: [{ label: 'nav.dashboard', href: '', icon: LayoutDashboard, permission: 'report.read' }] },
  {
    label: 'nav.group.operations',
    items: [
      { label: 'nav.liveOrders', href: '/orders', icon: ClipboardList, permission: 'order.read' },
      { label: 'nav.orderHistory', href: '/orders/history', icon: History, permission: 'order.read' },
      { label: 'nav.deliveries', href: '/deliveries', icon: Bike, permission: 'delivery.manage' },
      { label: 'nav.kitchenDisplay', href: '/kitchen', icon: Monitor, permission: 'order.status.write', external: true },
    ],
  },
  {
    label: 'nav.group.menu',
    items: [
      { label: 'nav.menu', href: '/menu', icon: UtensilsCrossed, permission: 'menu.read' },
      { label: 'nav.offers', href: '/marketing/offers', icon: BadgePercent, permission: 'coupon.manage' },
      { label: 'nav.coupons', href: '/marketing/coupons', icon: TicketPercent, permission: 'coupon.manage' },
      { label: 'nav.loyalty', href: '/marketing/loyalty', icon: Stamp, permission: 'coupon.manage' },
    ],
  },
  {
    label: 'nav.group.insights',
    items: [
      { label: 'nav.reports', href: '/reports', icon: BarChart3, permission: 'report.read' },
      { label: 'nav.reviews', href: '/reviews', icon: Star, permission: 'review.read' },
    ],
  },
  {
    label: 'nav.group.money',
    items: [{ label: 'nav.payments', href: '/payments', icon: Receipt, permission: 'report.read' }],
  },
  {
    label: 'nav.group.team',
    items: [
      { label: 'nav.staff', href: '/staff', icon: Users, permission: 'staff.read' },
      { label: 'nav.devices', href: '/settings/devices', icon: Monitor, permission: 'staff.read' },
    ],
  },
  {
    label: 'nav.group.settings',
    items: [
      { label: 'nav.settings', href: '/settings', icon: Settings, permission: 'restaurant.write' },
      { label: 'nav.activity', href: '/activity', icon: Activity, permission: 'activity.read' },
    ],
  },
];

const ALL: readonly AdminRole[] = ['super', 'support', 'sales'];
const SUPPORT: readonly AdminRole[] = ['super', 'support'];
const SALES: readonly AdminRole[] = ['super', 'sales'];
const SUPER: readonly AdminRole[] = ['super'];

export const ADMIN_NAV: NavGroup[] = [
  {
    label: 'nav.group.overview',
    items: [
      { label: 'nav.admin.dashboard', href: '/admin', icon: LayoutDashboard, roles: ALL },
      { label: 'nav.admin.search', href: '/admin/search', icon: Search, roles: ALL },
    ],
  },
  {
    label: 'nav.group.partners',
    items: [
      { label: 'nav.admin.applications', href: '/admin/applications', icon: FileText, roles: SALES },
      { label: 'nav.admin.merchants', href: '/admin/merchants', icon: Store, roles: ALL },
      { label: 'nav.admin.restaurants', href: '/admin/restaurants', icon: UtensilsCrossed, roles: ALL },
      { label: 'nav.admin.terminals', href: '/admin/terminals', icon: CreditCard, roles: ALL },
    ],
  },
  {
    label: 'nav.group.operations',
    items: [
      { label: 'nav.admin.orders', href: '/admin/orders', icon: ListOrdered, roles: SUPPORT },
      { label: 'nav.admin.customers', href: '/admin/customers', icon: Users, roles: SUPPORT },
      { label: 'nav.admin.complaints', href: '/admin/complaints', icon: MessageSquareWarning, roles: SUPPORT },
      { label: 'nav.admin.reviews', href: '/admin/reviews', icon: Flag, roles: SUPPORT },
      { label: 'nav.admin.supportSessions', href: '/admin/support-sessions', icon: Timer, roles: SUPPORT },
    ],
  },
  {
    label: 'nav.group.money',
    items: [
      { label: 'nav.admin.payments', href: '/admin/payments', icon: Receipt, roles: SUPPORT },
      { label: 'nav.admin.fees', href: '/admin/fees', icon: FileSpreadsheet, roles: SUPER },
    ],
  },
  {
    label: 'nav.group.catalog',
    items: [
      { label: 'nav.admin.catalog', href: '/admin/catalog', icon: Tags, roles: SUPER },
      { label: 'nav.admin.serviceAreas', href: '/admin/service-areas', icon: MapPinned, roles: SUPER },
      { label: 'nav.admin.menuImport', href: '/admin/menu-import', icon: Upload, roles: SALES },
    ],
  },
  {
    label: 'nav.group.platform',
    items: [
      { label: 'nav.admin.admins', href: '/admin/admins', icon: ShieldCheck, roles: SUPER },
      { label: 'nav.admin.settings', href: '/admin/settings', icon: Settings, roles: SUPER },
      { label: 'nav.admin.templates', href: '/admin/templates', icon: Mail, roles: SUPER },
      { label: 'nav.admin.audit', href: '/admin/audit', icon: ScrollText, roles: SUPPORT },
      { label: 'nav.admin.dac7', href: '/admin/exports/dac7', icon: FileText, roles: SUPER },
      { label: 'nav.admin.system', href: '/admin/system', icon: Server, roles: SUPER },
    ],
  },
];

/** Customer bottom tabs (mobile) and account shortcuts. */
export const CUSTOMER_TABS: NavItem[] = [
  { label: 'nav.home', href: '/', icon: House },
  { label: 'nav.search', href: '/search', icon: Search },
  { label: 'nav.orders', href: '/account/orders', icon: ShoppingBag },
  { label: 'nav.account', href: '/account', icon: User },
];

/** Driver PWA bottom tabs. */
export const DRIVER_TABS: NavItem[] = [
  { label: 'nav.driver.tasks', href: '/delivery', icon: ClipboardList },
  { label: 'nav.driver.history', href: '/delivery/history', icon: History },
  { label: 'nav.driver.shift', href: '/delivery/shift', icon: Timer },
];

function filterGroups(groups: NavGroup[], keep: (item: NavItem) => boolean): NavGroup[] {
  return groups.map((group) => ({ ...group, items: group.items.filter(keep) })).filter((group) => group.items.length > 0);
}

export function merchantNav(permissions: readonly string[]): NavGroup[] {
  const has = new Set(permissions);
  return filterGroups(MERCHANT_NAV, (item) => !item.permission || has.has(item.permission));
}

export function adminNav(role: AdminRole): NavGroup[] {
  return filterGroups(ADMIN_NAV, (item) => !item.roles || item.roles.includes(role));
}

/** The item whose href is the longest prefix of `path` (so /orders/history beats /orders). */
export function findActiveHref(hrefs: string[], path: string): string | undefined {
  let best: string | undefined;
  for (const href of hrefs) {
    const matches = href === '' || href === '/' ? path === (href || '/') : path === href || path.startsWith(`${href}/`);
    if (matches && (best === undefined || href.length > best.length)) best = href;
  }
  return best;
}
