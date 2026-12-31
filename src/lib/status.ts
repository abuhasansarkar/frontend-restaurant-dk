import {
  Ban,
  BadgeCheck,
  Bell,
  BellRing,
  Bike,
  CalendarClock,
  Check,
  ChefHat,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  CreditCard,
  EyeOff,
  Flag,
  Hand,
  House,
  Loader,
  Lock,
  PackageCheck,
  Pause,
  Pencil,
  ShieldX,
  TimerOff,
  TriangleAlert,
  Undo2,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';

/** Tone families (docs/frontend-ui-design/01 §4). A tone always means the same thing. */
export type StatusTone = 'action' | 'progress' | 'transit' | 'success' | 'warning' | 'danger' | 'neutral' | 'dark';

interface StatusDef {
  tone: StatusTone;
  icon: LucideIcon;
}

const s = (tone: StatusTone, icon: LucideIcon): StatusDef => ({ tone, icon });

/** One map for the whole product. Labels live in `status.<domain>.<value>` in the dictionaries. */
export const STATUS_MAP = {
  order: {
    placed: s('action', BellRing),
    accepted: s('progress', Check),
    preparing: s('progress', ChefHat),
    ready: s('transit', PackageCheck),
    picked_up: s('transit', Hand),
    out_for_delivery: s('transit', Bike),
    delivered: s('success', House),
    completed: s('success', CircleCheck),
    delivery_failed: s('warning', TriangleAlert),
    rejected: s('danger', CircleX),
    cancelled_by_customer: s('danger', X),
    cancelled_by_restaurant: s('danger', X),
    cancelled_by_admin: s('danger', ShieldX),
    expired: s('danger', TimerOff),
    awaiting_payment: s('warning', CreditCard),
    payment_expired: s('danger', CreditCard),
  },
  payment: {
    unpaid: s('warning', Wallet),
    pending: s('transit', Loader),
    paid: s('dark', BadgeCheck),
    failed: s('danger', CircleX),
    uncollected: s('warning', TriangleAlert),
    cancelled: s('neutral', X),
    partially_refunded: s('warning', Undo2),
    refunded: s('neutral', Undo2),
  },
  assignment: {
    assigned: s('progress', Bell),
    accepted: s('progress', Check),
    picked_up: s('transit', Hand),
    out_for_delivery: s('transit', Bike),
    delivered: s('success', House),
    failed: s('danger', CircleX),
    unassigned: s('neutral', CircleDashed),
  },
  /** A driver shift's cash (D10); `ended` shows as to_reconcile. */
  shift: {
    open: s('transit', Clock),
    to_reconcile: s('warning', Wallet),
    reconciled: s('success', Lock),
  },
  merchant: {
    applied: s('action', Bell),
    verified: s('success', BadgeCheck),
    rejected: s('danger', CircleX),
    suspended: s('danger', ShieldX),
  },
  restaurant: {
    draft: s('neutral', Pencil),
    live: s('success', CircleCheck),
    paused: s('warning', Pause),
    suspended: s('danger', ShieldX),
  },
  /** The restaurant right now (computedStatus.state), M04. */
  restaurantNow: {
    open: s('success', CircleCheck),
    closed: s('neutral', Circle),
    paused: s('warning', Pause),
    hidden: s('neutral', EyeOff),
  },
  coupon: {
    live: s('success', CircleCheck),
    scheduled: s('progress', Clock),
    expired: s('neutral', CircleX),
    used_up: s('neutral', CircleDashed),
    inactive: s('neutral', Circle),
  },
  /** Timed offers (F42); follows the clock. */
  offer: {
    running: s('success', CircleCheck),
    today: s('progress', Clock),
    scheduled: s('progress', CalendarClock),
    paused: s('warning', Pause),
    ended: s('neutral', CircleX),
  },
  membership: {
    active: s('success', CircleCheck),
    deactivated: s('neutral', Circle),
    removed: s('neutral', X),
  },
  application: {
    pending: s('action', Bell),
    approved: s('success', CircleCheck),
    rejected: s('danger', CircleX),
  },
  posDevice: {
    pending: s('warning', Clock),
    verified: s('success', BadgeCheck),
    rejected: s('danger', CircleX),
    inactive: s('neutral', Circle),
  },
  review: {
    pending: s('warning', Clock),
    published: s('success', CircleCheck),
    reported: s('warning', Flag),
    hidden: s('neutral', EyeOff),
  },
  complaint: {
    open: s('action', Bell),
    in_progress: s('progress', Loader),
    resolved: s('success', CircleCheck),
  },
  paymentSession: {
    open: s('transit', Clock),
    completed: s('success', CircleCheck),
    expired: s('neutral', TimerOff),
    failed: s('danger', CircleX),
  },
  /** A restaurant's connected PSP account (M18, SA08). */
  paymentAccount: {
    pending: s('warning', Clock),
    enabled: s('success', CircleCheck),
    restricted: s('danger', TriangleAlert),
    disabled: s('neutral', Circle),
  },
  menuItem: {
    available: s('success', CircleCheck),
    sold_out: s('warning', Clock),
    unavailable: s('neutral', EyeOff),
    draft: s('warning', Pencil),
  },
  /** A user account (admin customers, AD07). */
  account: {
    active: s('success', CircleCheck),
    blocked: s('danger', Ban),
    deleted: s('neutral', X),
  },
  /** Outbox events (SA07). */
  outbox: {
    pending: s('progress', Loader),
    published: s('success', CircleCheck),
    dead: s('danger', TriangleAlert),
  },
  /** POS terminal vs our sales records (AD03/AD12). */
  posMatch: {
    match: s('success', CircleCheck),
    cvr_mismatch: s('warning', TriangleAlert),
    invoice_mismatch: s('warning', TriangleAlert),
    not_found: s('danger', CircleX),
  },
  dataExport: {
    pending: s('progress', Loader),
    ready: s('success', CircleCheck),
    failed: s('danger', CircleX),
    expired: s('neutral', TimerOff),
  },
} as const satisfies Record<string, Record<string, StatusDef>>;

export type StatusDomain = keyof typeof STATUS_MAP;
export type StatusValue<D extends StatusDomain> = keyof (typeof STATUS_MAP)[D] & string;

const UNKNOWN: StatusDef = { tone: 'neutral', icon: Circle };

/** Look up a status. Unknown values fall back to neutral (the caller shows the raw value). */
export function getStatus(domain: StatusDomain, value: string): StatusDef & { known: boolean } {
  const def = (STATUS_MAP[domain] as Record<string, StatusDef>)[value];
  return def ? { ...def, known: true } : { ...UNKNOWN, known: false };
}

/** Tailwind classes per tone. AA-verified pairs from 01 §2. */
export const TONE_CLASSES: Record<StatusTone, string> = {
  action: 'bg-brand-700 text-white border-transparent',
  progress: 'bg-brand-100 text-brand-900 border-transparent',
  transit: 'bg-info-tint text-info-ink border-transparent',
  success: 'bg-success-tint text-success-ink border-transparent',
  warning: 'bg-warning-tint text-warning-ink border-transparent',
  danger: 'bg-danger-tint text-danger-ink border-transparent',
  neutral: 'bg-neutral-tint text-neutral-ink border-transparent',
  dark: 'bg-ink-800 text-white border-transparent',
};
