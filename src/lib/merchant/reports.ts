'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { reportDay } from './orders';

type R<P extends keyof paths> = paths[P] extends { get: { responses: { 200: { content: { 'application/json': infer T } } } } } ? T : never;
const base = '/api/v1/merchant/restaurants/{restaurantId}' as const;
export type SummaryReport = R<`${typeof base}/reports/summary`>;
export type ItemsReport = R<`${typeof base}/reports/items`>;
export type FulfilmentReport = R<`${typeof base}/reports/fulfilment`>;
export type CancellationsReport = R<`${typeof base}/reports/cancellations`>;
export type DriversReport = R<`${typeof base}/reports/drivers`>;
export type PaymentsSummary = R<`${typeof base}/payments/summary`>;
export type StatementList = R<`${typeof base}/reports/statements`>;
export type Statement = R<`${typeof base}/reports/statements/{period}`>;

/** Backend config/reports.ts. */
export const REPORT_MAX_DAYS = 366;

export const PERIODS = ['today', 'yesterday', 'last7', 'last30', 'thisMonth', 'lastMonth', 'custom'] as const;
export type PeriodPreset = (typeof PERIODS)[number];
export type Range = { from: string; to: string };

const DAY = 86_400_000;
const toMs = (day: string) => Date.parse(`${day}T12:00:00Z`);
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => fromMs(toMs(day) + n * DAY);
export const daysBetween = (from: string, to: string) => Math.round((toMs(to) - toMs(from)) / DAY) + 1;
const isDay = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toMs(s));

/** Report days (04:00 cut-off) for a preset; `custom` takes `from`/`to` as given. */
export function presetRange(preset: PeriodPreset, custom?: Partial<Range>, now = new Date()): Range {
  const today = reportDay(0, now);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: reportDay(-1, now), to: reportDay(-1, now) };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'thisMonth':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'lastMonth': {
      const end = addDays(`${today.slice(0, 7)}-01`, -1);
      return { from: `${end.slice(0, 7)}-01`, to: end };
    }
    case 'custom':
      return { from: isDay(custom?.from) ? custom.from : addDays(today, -6), to: isDay(custom?.to) ? custom.to : today };
    default:
      return { from: addDays(today, -6), to: today };
  }
}

/** The period of the same length just before. */
export const previousRange = ({ from, to }: Range): Range => {
  const len = daysBetween(from, to);
  return { from: addDays(from, -len), to: addDays(from, -1) };
};

export function rangeProblem({ from, to }: Range): 'order' | 'tooLong' | null {
  if (from > to) return 'order';
  if (daysBetween(from, to) > REPORT_MAX_DAYS) return 'tooLong';
  return null;
}

/** Day buckets up to two months; weeks beyond (the chart stays readable). */
export const groupingFor = (r: Range) => (daysBetween(r.from, r.to) <= 62 ? ('day' as const) : ('week' as const));

/** F41: all my restaurants together, best sales first. */
export function useBranchOverview(range: Range) {
  return useQuery({
    queryKey: ['merchant', 'overview', range.from, range.to],
    staleTime: 60_000,
    queryFn: async () => (await api.GET('/api/v1/merchant/overview', { params: { query: { from: range.from, to: range.to } } })).data!,
  });
}

export function useReport<T>(name: 'summary' | 'items' | 'fulfilment' | 'cancellations' | 'drivers', rid: string, range: Range, enabled = true) {
  return useQuery({
    queryKey: ['merchant', rid, 'report', name, range.from, range.to],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const query = {
        from: range.from,
        to: range.to,
        ...(name === 'summary' ? { groupBy: groupingFor(range) } : {}),
        ...(name === 'items' ? { limit: 100 } : {}),
      };
      const { data } = await api.GET(`${base}/reports/${name}` as `${typeof base}/reports/summary`, {
        params: { path: { restaurantId: rid }, query } as never,
      });
      return data as unknown as T;
    },
  });
}

/** Saves a response body as a file. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** GET a file from the API (with the session) and save it. */
export async function downloadFile(path: string, params: { path: Record<string, string>; query?: Record<string, string> }, filename: string) {
  const { data } = await api.GET(path as `${typeof base}/reports/summary`, { params: params as never, parseAs: 'blob' });
  saveBlob(data as unknown as Blob, filename);
}
