// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/errors';

const post = vi.fn();
vi.mock('@/lib/api/client', () => ({ api: { POST: (...args: unknown[]) => post(...args) } }));

const { QueueBusyError, replayOutbox, sendOrQueue } = await import('./outbox');

const STORAGE_KEY = 'rdk.driver.outbox.v1';
const queue = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as { key: string; taskId: string }[];
const action = (taskId = 't1') => ({ taskId, orderNumber: 'DP-1', kind: 'picked-up' as const, body: { version: 3 } });
const setOnline = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });
const conflict = () => new ApiError({ type: 'x', title: 'Conflict', status: 409, code: 'ASSIGNMENT_STATE_CONFLICT' } as never);

beforeEach(() => {
  localStorage.clear();
  post.mockReset();
  setOnline(true);
});

describe('driver outbox', () => {
  it('sends at once when online', async () => {
    post.mockResolvedValue({ data: { version: 4 } });
    expect(await sendOrQueue(action())).toEqual({ queued: false });
    expect(post).toHaveBeenCalledWith('/api/v1/delivery/tasks/{taskId}/picked-up', expect.objectContaining({ body: { version: 3 } }));
    expect(queue()).toEqual([]);
  });

  it('queues when offline, without trying the network', async () => {
    setOnline(false);
    expect(await sendOrQueue(action())).toEqual({ queued: true });
    expect(post).not.toHaveBeenCalled();
    expect(queue()).toHaveLength(1);
  });

  it('queues when the connection drops mid-request, and replays with the same idempotency key', async () => {
    post.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await sendOrQueue(action())).toEqual({ queued: true });
    const firstKey = post.mock.calls[0]![1].params.header['idempotency-key'];
    expect(queue()[0]!.key).toBe(firstKey);

    post.mockResolvedValue({ data: {} });
    const outcome = await replayOutbox();
    expect(outcome).toMatchObject({ pending: 0, rejected: [] });
    expect(outcome.sent).toHaveLength(1);
    expect(post.mock.calls[1]![1].params.header['idempotency-key']).toBe(firstKey);
    expect(queue()).toEqual([]);
  });

  it('drops an action the server refuses and stops at a network failure', async () => {
    setOnline(false);
    await sendOrQueue(action('t1'));
    await sendOrQueue(action('t2'));
    await sendOrQueue(action('t3'));
    setOnline(true);
    post.mockRejectedValueOnce(conflict()).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const outcome = await replayOutbox();
    expect(outcome.rejected.map((r) => r.action.taskId)).toEqual(['t1']);
    expect(outcome.pending).toBe(2);
    expect(queue().map((a) => a.taskId)).toEqual(['t2', 't3']);
  });

  it('allows one waiting action per task', async () => {
    setOnline(false);
    await sendOrQueue(action());
    await expect(sendOrQueue(action())).rejects.toBeInstanceOf(QueueBusyError);
  });

  it('passes server errors through when online', async () => {
    post.mockRejectedValue(conflict());
    await expect(sendOrQueue(action())).rejects.toBeInstanceOf(ApiError);
    expect(queue()).toEqual([]);
  });
});
