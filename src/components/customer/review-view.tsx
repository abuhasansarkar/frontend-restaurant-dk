'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { FormError } from '@/components/auth/form-error';
import { isApiError } from '@/lib/api/errors';
import { editReview, submitReview, useMyReviews, type MyReview } from '@/lib/customer/account';
import { useCheckout } from '@/lib/customer/checkout';
import { customerErrorMessage } from '@/lib/customer/errors';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime } from '@/lib/format';
import type { MessageKey } from '@/i18n/translate';
import { useHref, useLocale, useT } from '@/i18n/client';

const REVIEWABLE = new Set(['delivered', 'completed', 'picked_up']);
const ERRORS: Partial<Record<string, MessageKey>> = {
  REVIEW_NOT_ALLOWED: 'customer.review.errors.REVIEW_NOT_ALLOWED',
  REVIEW_WINDOW_CLOSED: 'customer.review.errors.REVIEW_WINDOW_CLOSED',
  REVIEW_EXISTS: 'customer.review.errors.REVIEW_EXISTS',
  REVIEW_EDIT_WINDOW_CLOSED: 'customer.review.errors.REVIEW_EDIT_WINDOW_CLOSED',
};

/** Five-star radio group: arrow keys move, the label says "n of 5 stars". */
function RatingInput({ value, onChange, invalid }: { value: number; onChange: (n: number) => void; invalid?: boolean }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t('customer.review.rating')} aria-invalid={invalid || undefined} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className="cursor-pointer rounded-md p-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600">
          <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" />
          <span className="sr-only">{t('customer.review.star', { n })}</span>
          <Star aria-hidden className={cn('size-9', n <= value ? 'fill-rating text-rating' : 'text-ink-300')} />
        </label>
      ))}
    </div>
  );
}

/** C12 — rate one order of a checkout; edits the existing review while it is still editable. */
export function ReviewView() {
  const t = useT();
  const { checkoutId, orderId } = useParams<{ checkoutId: string; orderId: string }>();
  const checkout = useCheckout(checkoutId);
  const reviews = useMyReviews();

  if (checkout.isPending || reviews.isPending) return <Skeleton className="h-80 rounded-lg" />;
  if (checkout.isError) return <ErrorState error={checkout.error} onRetry={() => checkout.refetch()} />;
  const order = checkout.data.orders.find((o) => o.id === orderId);
  if (!order || !REVIEWABLE.has(order.status)) {
    return <EmptyState icon={<Star />} title={t('customer.review.notReviewable')} />;
  }
  const existing = reviews.data?.find((r) => r.orderId === orderId);
  return (
    <ReviewForm
      key={orderId}
      checkoutId={checkoutId}
      orderId={orderId}
      restaurant={order.restaurant.name}
      orderNumber={order.orderNumber}
      orderedAt={order.createdAt}
      existing={existing}
    />
  );
}

function ReviewForm({
  checkoutId,
  orderId,
  restaurant,
  orderNumber,
  orderedAt,
  existing,
}: {
  checkoutId: string;
  orderId: string;
  restaurant: string;
  orderNumber: string;
  orderedAt: string;
  existing: MyReview | undefined;
}) {
  const t = useT();
  const locale = useLocale();
  const href = useHref();
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [comment, setComment] = useState(existing?.comment ?? '');
  const [showError, setShowError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<MyReview | null>(null);
  // Editable until the server's deadline; compared when the user acts, not during render.
  const [canEdit] = useState(() => !existing || new Date(existing.editableUntil).getTime() > Date.now());

  async function send() {
    if (!rating) return setShowError(true);
    setBusy(true);
    setError(null);
    try {
      const review = existing ? await editReview(existing.id, rating, comment) : await submitReview(orderId, rating, comment);
      setSaved(review);
      await queryClient.invalidateQueries({ queryKey: ['my-reviews'] });
    } catch (err) {
      setError(isApiError(err) && err.code in ERRORS ? t(ERRORS[err.code]!) : customerErrorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <Link href={href(`/orders/${checkoutId}`)} className="inline-flex items-center gap-1 text-caption font-semibold text-brand-800 hover:underline">
      <ArrowLeft aria-hidden className="size-4" />
      {t('customer.review.back')}
    </Link>
  );

  if (saved) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border-subtle bg-surface p-8 text-center shadow-e1">
        <CheckCircle2 aria-hidden className="size-10 text-success" />
        <h1 className="text-h2 font-bold text-ink-900">{t('customer.review.thanks')}</h1>
        {saved.status === 'pending' ? <p className="text-body text-ink-600">{t('customer.review.pending')}</p> : null}
        {back}
      </div>
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      {back}
      <form
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="flex flex-col gap-5 rounded-lg border border-border-subtle bg-surface p-6 shadow-e1"
      >
        <div>
          <h1 className="text-h2 font-bold text-ink-900">{t('customer.review.title', { name: restaurant })}</h1>
          <p className="text-caption text-ink-600">{t('customer.review.meta', { no: orderNumber, date: formatDate(orderedAt, locale) })}</p>
        </div>
        <FormError message={error} />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-body font-semibold text-ink-900">{t('customer.review.rating')}</legend>
          <RatingInput value={rating} onChange={setRating} invalid={showError && !rating} />
          {showError && !rating ? <p className="text-caption text-danger-ink">{t('customer.review.ratingRequired')}</p> : null}
        </fieldset>
        <Field label={t('customer.review.comment')} hint={`${comment.length}/1000 · ${t('customer.review.commentHint')}`}>
          <Textarea rows={5} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        {existing ? (
          <p className="text-caption text-ink-600">{t('customer.review.editableUntil', { date: formatDateTime(existing.editableUntil, locale) })}</p>
        ) : null}
        <Button type="submit" size="lg" loading={busy} disabled={!canEdit} className="self-start">
          {existing ? t('customer.review.save') : t('customer.review.submit')}
        </Button>
      </form>
    </div>
  );
}
