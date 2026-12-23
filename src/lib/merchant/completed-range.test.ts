import { expect, it } from 'vitest';
import { completedRange } from './orders';

it('includes post-midnight orders up to the 04:00 Copenhagen reporting cutoff', () => {
  expect(completedRange('2026-12-22', '2026-12-22', 'report')).toEqual({
    from: '2026-12-22T03:00:00.000Z',
    to: '2026-12-23T03:00:00.000Z',
  });
  expect(completedRange('2026-12-22', '2026-12-22', 'calendar').to).toBe('2026-12-22T23:00:00.000Z');
  expect(completedRange('2026-03-28', '2026-03-28', 'report').to).toBe('2026-03-29T02:00:00.000Z');
});
