'use client';

import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, PermissionState } from '@/components/ui/states';
import { FormError } from '@/components/auth/form-error';
import { cn } from '@/lib/cn';
import { ADMIN_PAGE_SIZE, ADMIN_REASON, adminErrorMessage, useAdmin, type AdminPermission } from '@/lib/admin/admin';
import { useT } from '@/i18n/client';

/** Thrown by an `onConfirm` for input it rejects itself; its message is shown as is. */
export class InputError extends Error {}

export const card = 'rounded-lg border border-border-subtle bg-surface p-5 shadow-e1';

/** Renders the page only for admins whose role has `perm` (the nav hides it too; a typed URL lands here). */
export function Need({ perm, children }: { perm: AdminPermission; children: ReactNode }) {
  const { can } = useAdmin();
  return can(perm) ? <>{children}</> : <PermissionState />;
}

export function SearchBox({ value, onChange, label, className }: { value: string; onChange: (v: string) => void; label: string; className?: string }) {
  return (
    <label className={cn('relative min-w-60 flex-1', className)}>
      <span className="sr-only">{label}</span>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-500" />
      <Input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} className="pl-9" />
    </label>
  );
}

/** Prev/next for lists the API pages by 50 without a total. */
export function Pager({ page, count, onPage }: { page: number; count: number; onPage: (p: number) => void }) {
  const t = useT();
  if (page === 1 && count < ADMIN_PAGE_SIZE) return null;
  return (
    <nav aria-label={t('admin.common.pages')} className="flex items-center justify-end gap-2">
      <span className="tnum text-caption text-ink-600">{t('common.page', { page })}</span>
      <Button variant="outline" size="sm" disabled={page === 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft aria-hidden />
        {t('common.previous')}
      </Button>
      <Button variant="outline" size="sm" disabled={count < ADMIN_PAGE_SIZE} onClick={() => onPage(page + 1)}>
        {t('common.next')}
        <ChevronRight aria-hidden />
      </Button>
    </nav>
  );
}

/** "Load more" for cursor lists. */
export function LoadMore({ hasNext, loading, onMore }: { hasNext: boolean; loading: boolean; onMore: () => void }) {
  const t = useT();
  if (!hasNext) return null;
  return (
    <Button variant="outline" className="self-center" loading={loading} onClick={onMore}>
      {t('admin.common.loadMore')}
    </Button>
  );
}

/** Skeleton / error / empty around a list. */
export function ListState({
  query,
  empty,
  emptyTitle,
  emptyBody,
  children,
}: {
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  empty: boolean;
  emptyTitle: string;
  emptyBody?: string;
  children: ReactNode;
}) {
  if (query.isPending) return <Skeleton className="h-72 rounded-lg" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} className={card} />;
  if (empty) return <EmptyState title={emptyTitle} body={emptyBody} className={card} />;
  return <>{children}</>;
}

/** A plain data table: header row from `columns`, rows as children. Scrolls sideways on small screens. */
export function DataTable({ caption, columns, children, numeric = [] }: { caption: string; columns: string[]; children: ReactNode; numeric?: number[] }) {
  const t = useT();
  return (
    <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface shadow-e1">
      <table className="w-full text-left text-body">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border-subtle bg-surface-sunken text-caption text-ink-600">
          <tr>
            {columns.map((c, i) => (
              <th key={c || `col-${i}`} scope="col" className={cn('px-4 py-3 font-semibold whitespace-nowrap', numeric.includes(i) && 'text-right')}>
                {/* A blank column (row buttons) still needs a header name for screen readers. */}
                {c || <span className="sr-only">{t('common.actions')}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle">{children}</tbody>
      </table>
    </div>
  );
}

export const td = 'px-4 py-3 align-top';

/** Definition list in two columns. */
export function Facts({ items, className }: { items: [string, ReactNode][]; className?: string }) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-3 sm:grid-cols-2', className)}>
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-caption text-ink-600">{k}</dt>
          <dd className="text-body break-words text-ink-900">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Section({ title, actions, children, className }: { title: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn(card, 'flex flex-col gap-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h3 font-bold text-ink-900">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/**
 * Every admin write needs a reason (10–500 characters, audited). `onConfirm` throws on failure;
 * the message is shown in the dialog and it stays open.
 */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  children,
  errors,
  min = ADMIN_REASON.min,
  max = ADMIN_REASON.max,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: (reason: string) => Promise<void>;
  children?: ReactNode;
  errors?: Parameters<typeof adminErrorMessage>[2];
  /** Some endpoints take shorter reasons (order cancel: 3–200). */
  min?: number;
  max?: number;
}) {
  const t = useT();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const short = reason.trim().length < min;

  function change(o: boolean) {
    if (!o) {
      setReason('');
      setError(null);
      setTried(false);
    }
    onOpenChange(o);
  }

  async function submit() {
    setTried(true);
    if (short) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
      change(false);
    } catch (e) {
      setError(e instanceof InputError ? e.message : adminErrorMessage(t, e, errors));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        title={title}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={() => void submit()}>
              {confirmLabel}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {body ? <div className="text-body text-ink-800">{body}</div> : null}
          {children}
          <Field
            label={t('admin.common.reason')}
            hint={t('admin.common.reasonHint', { min })}
            error={tried && short ? t('admin.common.reasonShort', { min }) : undefined}
            required
          >
            <Textarea rows={3} maxLength={max} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <FormError message={error} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Tabs that filter a list (status). */
export function FilterTabs<T extends string>({
  value,
  options,
  onChange,
  label,
  render,
}: {
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  label: string;
  render: (v: T) => string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-border-subtle">
      {options.map((k) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={cn(
            '-mb-px h-11 border-b-2 px-4 text-body font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-brand-600',
            value === k ? 'border-brand-700 text-ink-900' : 'border-transparent text-ink-600 hover:text-ink-900',
          )}
        >
          {render(k)}
        </button>
      ))}
    </div>
  );
}
