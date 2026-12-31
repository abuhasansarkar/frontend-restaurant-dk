import { describe, expect, it } from 'vitest';
import openapi from '../../openapi/openapi.json';
import da from '@/i18n/messages/da.json';
import { shiftState } from './merchant/delivery';
import { getStatus, STATUS_MAP, type StatusDomain } from './status';

/** Every string enum in the API document. */
function enums(node: unknown, out: string[][] = []): string[][] {
  if (Array.isArray(node)) node.forEach((n) => enums(n, out));
  else if (node && typeof node === 'object') {
    const e = (node as { enum?: unknown }).enum;
    if (Array.isArray(e) && e.every((v) => typeof v === 'string')) out.push(e as string[]);
    Object.values(node).forEach((v) => enums(v, out));
  }
  return out;
}
const ALL = enums(openapi);

/** Values that identify the API enum behind each status domain (the longest matching enum wins). */
const SIGNATURES: Partial<Record<StatusDomain, string[]>> = {
  order: ['cancelled_by_admin', 'delivery_failed'],
  payment: ['uncollected', 'partially_refunded'],
  assignment: ['assigned', 'unassigned'],
  shift: ['open', 'ended', 'reconciled'],
  merchant: ['applied', 'verified', 'suspended'],
  restaurant: ['draft', 'live', 'paused', 'suspended'],
  review: ['published', 'reported', 'hidden'],
  complaint: ['in_progress', 'resolved'],
  offer: ['running', 'today', 'ended'],
  outbox: ['pending', 'published', 'dead'],
};

/** Domains where the UI shows a derived state instead of the raw API value. */
const DISPLAY: Partial<Record<StatusDomain, (v: string) => string>> = {
  shift: (v) => shiftState({ status: v as 'open' | 'ended' | 'reconciled' }),
};

describe('status map (01 §4)', () => {
  for (const [domain, signature] of Object.entries(SIGNATURES) as [StatusDomain, string[]][]) {
    it(`covers every API value of ${domain}`, () => {
      const source = ALL.filter((e) => signature.every((v) => e.includes(v))).sort((a, b) => b.length - a.length)[0];
      expect(source, `no API enum matches ${signature.join(',')}`).toBeDefined();
      const display = DISPLAY[domain] ?? ((v: string) => v);
      expect(source!.filter((v) => !(display(v) in STATUS_MAP[domain]))).toEqual([]);
    });
  }

  it('has a Danish label for every status', () => {
    const labels = (da as unknown as { status: Record<string, Record<string, string>> }).status;
    const missing = Object.entries(STATUS_MAP).flatMap(([domain, values]) =>
      Object.keys(values)
        .filter((v) => !labels[domain]?.[v])
        .map((v) => `${domain}.${v}`),
    );
    expect(missing).toEqual([]);
  });

  it('falls back to neutral for unknown values', () => {
    expect(getStatus('order', 'teleported')).toMatchObject({ known: false, tone: 'neutral' });
    expect(getStatus('order', 'placed').known).toBe(true);
  });
});
