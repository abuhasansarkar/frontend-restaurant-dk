'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, Phone } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/field';
import { StatusChip } from '@/components/ui/status-chip';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { customerErrorMessage } from '@/lib/customer/errors';
import { cn } from '@/lib/cn';
import { formatDateTime, formatPhone } from '@/lib/format';
import { useLocale, useT } from '@/i18n/client';

type CustomerComplaint = components['schemas']['CustomerComplaint'];
type Category = CustomerComplaint['category'];

/** Mirrors the backend: CUSTOMER_COMPLAINT_WINDOW_DAYS and CUSTOMER_COMPLAINT_MESSAGE_MIN. */
export const REPORT_WINDOW_DAYS = 14;
export const REPORT_MESSAGE_MIN = 10;
export const REPORT_MESSAGE_MAX = 2000;
const CATEGORIES: readonly Category[] = ['missing_item', 'wrong_order', 'late', 'quality', 'payment', 'driver', 'restaurant', 'other'];
const ERRORS = {
  COMPLAINT_ALREADY_OPEN: 'customer.report.errors.alreadyOpen',
  COMPLAINT_WINDOW_CLOSED: 'customer.report.errors.windowClosed',
  ORDER_NOT_REPORTABLE: 'customer.report.errors.notReportable',
} as const;

export function reportable(createdAt: string, now = Date.now()): boolean {
  return now - new Date(createdAt).getTime() <= REPORT_WINDOW_DAYS * 86_400_000;
}

function useOrderReports(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['customer', 'order-reports', orderId],
    enabled,
    queryFn: async () => {
      const { data } = await api.GET('/api/v1/orders/{orderId}/complaints', { params: { path: { orderId } } });
      return data!.items;
    },
  });
}

/** C11: report a problem with one order. The restaurant's phone stays the first line of help. */
export function ReportProblem({
  orderId,
  orderNumber,
  createdAt,
  restaurantPhone,
}: {
  orderId: string;
  orderNumber: string;
  createdAt: string;
  restaurantPhone: string | null;
}) {
  const t = useT();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const open = reportable(createdAt);
  const reports = useOrderReports(orderId, open);
  const [dialog, setDialog] = useState(false);
  const [category, setCategory] = useState<Category | null>(null);
  const [message, setMessage] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;
  const active = reports.data?.find((r) => r.status !== 'resolved');
  const latest = active ?? reports.data?.[0];
  const tooShort = message.trim().length < REPORT_MESSAGE_MIN;

  async function submit() {
    setTried(true);
    setError(null);
    if (!category || tooShort) return;
    setBusy(true);
    try {
      await api.POST('/api/v1/orders/{orderId}/complaints', { params: { path: { orderId } }, body: { category, message: message.trim() } });
      toast.success({ title: t('customer.report.sent'), description: t('customer.report.sentBody') });
      setDialog(false);
      setCategory(null);
      setMessage('');
      setTried(false);
      void queryClient.invalidateQueries({ queryKey: ['customer', 'order-reports', orderId] });
    } catch (err) {
      setError(customerErrorMessage(t, err, ERRORS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {latest ? (
        <p className="flex flex-wrap items-center gap-2 text-caption text-ink-700">
          <Flag aria-hidden className="size-4 text-ink-500" />
          {t('customer.report.existing', { date: formatDateTime(latest.createdAt, locale) })}
          <StatusChip domain="complaint" value={latest.status} />
        </p>
      ) : null}
      {!active ? (
        <Button variant="ghost" onClick={() => setDialog(true)}>
          <Flag aria-hidden />
          {t('customer.report.open')}
        </Button>
      ) : null}

      <Dialog open={dialog} onOpenChange={setDialog}>
        <DialogContent
          title={t('customer.report.title', { no: orderNumber })}
          description={t('customer.report.description')}
          footer={
            <>
              <DialogClose asChild>
                <Button variant="outline">{t('common.cancel')}</Button>
              </DialogClose>
              <Button loading={busy} onClick={submit}>
                {t('customer.report.submit')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            {restaurantPhone ? (
              <Alert tone="info">
                <span className="flex flex-wrap items-center gap-2">
                  {t('customer.report.callFirst')}
                  <a href={`tel:${restaurantPhone}`} className="inline-flex items-center gap-1 font-semibold text-brand-800 underline-offset-4 hover:underline">
                    <Phone aria-hidden className="size-4" />
                    {formatPhone(restaurantPhone)}
                  </a>
                </span>
              </Alert>
            ) : null}
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-caption font-semibold text-ink-900">
                {t('customer.report.category')}
                <span aria-hidden className="ml-0.5 text-danger">
                  *
                </span>
              </legend>
              <div
                role="radiogroup"
                aria-label={t('customer.report.category')}
                aria-invalid={(tried && !category) || undefined}
                className="flex flex-wrap gap-2"
              >
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={category === c}
                    onClick={() => setCategory(c)}
                    className={cn(
                      'min-h-11 rounded-full border px-4 text-body font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                      category === c ? 'border-ink-900 bg-ink-900 text-white' : 'border-border-strong bg-surface text-ink-800 hover:bg-surface-sunken',
                    )}
                  >
                    {t(`customer.report.categories.${c}`)}
                  </button>
                ))}
              </div>
              {tried && !category ? <p className="text-caption text-danger-ink">{t('customer.report.categoryRequired')}</p> : null}
            </fieldset>
            <Field
              label={t('customer.report.message')}
              required
              hint={`${message.length}/${REPORT_MESSAGE_MAX}`}
              error={tried && tooShort ? t('customer.report.messageTooShort', { n: REPORT_MESSAGE_MIN }) : undefined}
            >
              <Textarea rows={5} maxLength={REPORT_MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)} />
            </Field>
            {error ? <Alert tone="danger">{error}</Alert> : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
