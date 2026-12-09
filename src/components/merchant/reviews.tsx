'use client';

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Flag, MessageSquareReply, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field, NativeSelect, Textarea } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { StatusChip } from '@/components/ui/status-chip';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from '@/components/ui/toast';
import { FormError } from '@/components/auth/form-error';
import { PageHeader } from '@/components/shell/page-header';
import { useMerchant } from '@/components/shell/merchant-area';
import { api, type Schemas } from '@/lib/api/client';
import { cn } from '@/lib/cn';
import { formatDate, formatPercent, formatRating } from '@/lib/format';
import { merchantErrorMessage } from '@/lib/merchant/errors';
import { useLocale, useT } from '@/i18n/client';

type Review = Schemas['MerchantReview'];
type Filter = 'all' | 'unanswered' | 'low' | 'mid' | 'high';
const FILTERS: Filter[] = ['all', 'unanswered', 'low', 'mid', 'high'];
const matches = (r: Review, f: Filter) =>
  f === 'all' || (f === 'unanswered' ? !r.reply : f === 'low' ? r.rating <= 2 : f === 'mid' ? r.rating === 3 : r.rating >= 4);
/** The filters as API query (M15): filtered on the server, so every matching review is reachable. */
const FILTER_QUERY: Record<Filter, { rating?: string; unanswered?: 'true' }> = {
  all: {},
  unanswered: { unanswered: 'true' },
  low: { rating: '1,2' },
  mid: { rating: '3' },
  high: { rating: '4,5' },
};
const REPORT_REASONS = ['spam', 'offensive', 'personal_data', 'fake', 'other'] as const;

/** Backend config/reviews.ts. */
const REPLY_MAX = 1000;
const MIN_REVIEWS = 5;

const reviewsKey = (rid: string) => ['merchant', rid, 'reviews'] as const;

function useReviews(rid: string, filter: Filter = 'all') {
  return useInfiniteQuery({
    queryKey: [...reviewsKey(rid), filter],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      (
        await api.GET('/api/v1/merchant/restaurants/{restaurantId}/reviews', {
          params: { path: { restaurantId: rid }, query: { limit: 50, ...FILTER_QUERY[filter], ...(pageParam ? { cursor: pageParam } : {}) } },
        })
      ).data!,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

function Stars({ rating, size = 'md' }: { rating: number; size?: 'sm' | 'md' }) {
  const t = useT();
  return (
    <span role="img" aria-label={t('merchant.reviews.stars', { rating })} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          className={cn(size === 'sm' ? 'size-3.5' : 'size-4', n <= rating ? 'fill-rating text-rating' : 'fill-transparent text-border-strong')}
        />
      ))}
    </span>
  );
}

/** `/merchant/[rid]/reviews` (M15). */
export function ReviewsPage() {
  const t = useT();
  const { rid } = useMerchant();
  const reviews = useReviews(rid);
  const [filter, setFilter] = useState<Filter>('all');
  const filtered = useReviews(rid, filter);
  const list = filter === 'all' ? reviews : filtered;
  const all = useMemo(() => reviews.data?.pages.flatMap((p) => p.items) ?? [], [reviews.data]);
  const first = reviews.data?.pages[0];
  const shown = useMemo(() => list.data?.pages.flatMap((p) => p.items).filter((r) => matches(r, filter)) ?? [], [list.data, filter]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader className="mb-0" title={t('merchant.reviews.title')} description={t('merchant.reviews.intro')} />
      {reviews.isPending ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : reviews.isError ? (
        <ErrorState error={reviews.error} onRetry={() => void reviews.refetch()} variant="page" />
      ) : all.length === 0 ? (
        <EmptyState
          icon={<Star />}
          title={t('merchant.reviews.emptyTitle')}
          body={t('merchant.reviews.emptyBody')}
          className="rounded-lg border border-border-subtle bg-surface p-6 shadow-e1"
        />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
          <Summary stats={first!.stats} loaded={all} complete={!reviews.hasNextPage} />
          <div className="flex flex-col gap-4">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
              <TabsList aria-label={t('merchant.reviews.filter')}>
                {FILTERS.map((f) => (
                  <TabsTrigger noPanel key={f} value={f}>
                    {t(`merchant.reviews.filters.${f}`)}
                    {/* Exact counts only once every review is loaded. */}
                    {reviews.hasNextPage ? '' : ` (${all.filter((r) => matches(r, f)).length})`}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <ul aria-label={t('merchant.reviews.title')} className="flex flex-col gap-3">
              {shown.map((r) => (
                <ReviewCard key={r.id} review={r} />
              ))}
            </ul>
            {list.isPending ? <Skeleton className="h-40 rounded-lg" /> : null}
            {list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : null}
            {list.isSuccess && shown.length === 0 ? <p className="text-body text-ink-600">{t('merchant.reviews.noneInFilter')}</p> : null}
            {list.hasNextPage ? (
              <Button variant="outline" className="self-center" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                {t('merchant.reviews.loadMore')}
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

function Summary({ stats, loaded, complete }: { stats: { count: number; average: number | null; shownFrom: number }; loaded: Review[]; complete: boolean }) {
  const t = useT();
  const locale = useLocale();
  const counts = [5, 4, 3, 2, 1].map((n) => ({ n, count: loaded.filter((r) => r.rating === n).length }));
  const max = Math.max(1, ...counts.map((c) => c.count));
  const answered = loaded.filter((r) => r.reply).length;
  const enough = stats.count >= (stats.shownFrom || MIN_REVIEWS);
  return (
    <section
      aria-labelledby="rating-summary"
      className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1 lg:sticky lg:top-20"
    >
      <h2 id="rating-summary" className="sr-only">
        {t('merchant.reviews.summary')}
      </h2>
      {enough && stats.average !== null ? (
        <div className="flex items-center gap-3">
          <span className="tnum text-[2.5rem] leading-none font-bold text-ink-900">{formatRating(stats.average, locale)}</span>
          <div>
            <Stars rating={Math.round(stats.average)} />
            <p className="text-caption text-ink-600">{t('merchant.reviews.count', { count: stats.count })}</p>
          </div>
        </div>
      ) : (
        <p className="text-body text-ink-800">
          {t('merchant.reviews.count', { count: stats.count })} · {t('merchant.reviews.minReviews', { min: stats.shownFrom || MIN_REVIEWS })}
        </p>
      )}
      <dl className="flex flex-col gap-1.5">
        {counts.map(({ n, count }) => (
          <div key={n} className="grid grid-cols-[2.5rem_1fr_2rem] items-center gap-2 text-caption">
            <dt className="tnum text-ink-700">{t('merchant.reviews.starLabel', { n })}</dt>
            <dd className="h-2 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
              <div className="h-full rounded-full bg-rating" style={{ width: `${(count / max) * 100}%` }} />
            </dd>
            <dd className="tnum text-right text-ink-700">{count}</dd>
          </div>
        ))}
      </dl>
      <p className="text-caption text-ink-600">
        {complete ? t('merchant.reviews.last12') : t('merchant.reviews.distributionLoaded', { count: loaded.length })}
      </p>
      <p className="text-body text-ink-800">{t('merchant.reviews.replyRate', { rate: formatPercent(loaded.length ? answered / loaded.length : 0, locale) })}</p>
    </section>
  );
}

function ReviewCard({ review: r }: { review: Review }) {
  const t = useT();
  const locale = useLocale();
  const { rid, can } = useMerchant();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [text, setText] = useState(r.reply?.text ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canReply = can('review.reply');

  async function save() {
    const value = text.trim();
    if (!value) {
      setError(t('merchant.reviews.replyRequired'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.POST('/api/v1/merchant/restaurants/{restaurantId}/reviews/{reviewId}/reply', {
        params: { path: { restaurantId: rid, reviewId: r.id } },
        body: { reply: value },
      });
      await queryClient.invalidateQueries({ queryKey: reviewsKey(rid) });
      toast.success({ title: t('merchant.reviews.replySaved') });
      setEditing(false);
    } catch (e) {
      setError(merchantErrorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  const composerId = `reply-${r.id}`;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-5 shadow-e1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars rating={r.rating} />
        <span className="font-semibold text-ink-900">{r.author}</span>
        <span className="text-caption text-ink-600">{formatDate(r.createdAt, locale)}</span>
        {r.edited ? <span className="text-caption text-ink-600">{t('merchant.reviews.edited')}</span> : null}
        {r.status !== 'published' ? <StatusChip domain="review" value={r.status} size="sm" /> : null}
      </div>
      {r.comment ? (
        <p className="text-body whitespace-pre-line text-ink-800">{r.comment}</p>
      ) : (
        <p className="text-body text-ink-500 italic">{t('merchant.reviews.noComment')}</p>
      )}

      {r.reply && !editing ? (
        <div className="ml-4 flex flex-col gap-1 border-l-2 border-brand-600 pl-4">
          <p className="text-caption font-semibold text-ink-700">
            {t('merchant.reviews.yourReply')}
            {r.reply.at ? ` · ${formatDate(r.reply.at, locale)}` : ''}
          </p>
          <p className="text-body whitespace-pre-line text-ink-800">{r.reply.text}</p>
          {canReply ? (
            <Button size="sm" variant="link" className="self-start" onClick={() => setEditing(true)}>
              {t('merchant.reviews.editReply')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {!editing ? (
        <div className="flex flex-wrap gap-2">
          {canReply && !r.reply ? (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)} aria-label={t('merchant.reviews.replyTo', { author: r.author })}>
              <MessageSquareReply aria-hidden className="size-4" />
              {t('merchant.reviews.reply')}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => setReporting(true)} aria-label={t('merchant.reviews.reportFor', { author: r.author })}>
            <Flag aria-hidden className="size-4" />
            {t('merchant.reviews.report')}
          </Button>
        </div>
      ) : null}
      <Dialog open={reporting} onOpenChange={setReporting}>
        {reporting ? <ReportReview review={r} onDone={() => setReporting(false)} /> : null}
      </Dialog>

      {editing ? (
        <form
          noValidate
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label htmlFor={composerId} className="text-body font-semibold text-ink-900">
            {t('merchant.reviews.publicReply')}
          </label>
          <Textarea
            id={composerId}
            rows={4}
            maxLength={REPLY_MAX}
            value={text}
            autoFocus
            onChange={(e) => setText(e.target.value)}
            aria-describedby={`${composerId}-hint`}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-ink-600">
            <span id={`${composerId}-hint`}>{t('merchant.reviews.guidance')}</span>
            <span className="tnum">
              {text.length} / {REPLY_MAX}
            </span>
          </div>
          <FormError message={error} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={busy}>
              {t('merchant.reviews.publish')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditing(false);
                setText(r.reply?.text ?? '');
                setError(null);
              }}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

/** Flag a review for the platform's moderators (once per review; it stays visible until they decide). */
function ReportReview({ review, onDone }: { review: Review; onDone: () => void }) {
  const t = useT();
  const [reason, setReason] = useState<(typeof REPORT_REASONS)[number] | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!reason) return setError(t('merchant.reviews.reportReasonRequired'));
    if (reason === 'other' && note.trim().length < 3) return setError(t('merchant.reviews.reportNoteRequired'));
    setBusy(true);
    setError(null);
    try {
      await api.POST('/api/v1/reviews/{id}/report', { params: { path: { id: review.id } }, body: { reason, ...(note.trim() ? { note: note.trim() } : {}) } });
      toast.success({ title: t('merchant.reviews.reported') });
      onDone();
    } catch (e) {
      setError(merchantErrorMessage(t, e, { ALREADY_REPORTED: 'merchant.reviews.alreadyReported' }));
      setBusy(false);
    }
  }

  return (
    <DialogContent
      size="sm"
      title={t('merchant.reviews.reportTitle', { author: review.author })}
      description={t('merchant.reviews.reportNote')}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="outline">{t('common.cancel')}</Button>
          </DialogClose>
          <Button loading={busy} onClick={() => void send()}>
            {t('merchant.reviews.reportSubmit')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FormError message={error} />
        <Field label={t('merchant.reviews.reportReason')} required>
          <NativeSelect value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
            <option value="">{t('merchant.reviews.reportChoose')}</option>
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`merchant.reviews.reportReasons.${r}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('merchant.reviews.reportDetails')} required={reason === 'other'} optionalText={reason === 'other' ? undefined : t('common.optional')}>
          <Textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </DialogContent>
  );
}
