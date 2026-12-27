import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, it, expect, vi } from 'vitest';

function worker() {
  type Event = Record<string, unknown>;
  const handlers = new Map<string, (event: Event) => void>();
  const showNotification = vi.fn(),
    openWindow = vi.fn();
  const self = {
    location: { origin: 'https://orders.test' },
    registration: { showNotification },
    clients: { matchAll: async () => [], openWindow },
    addEventListener: (type: string, handler: (event: Event) => void) => handlers.set(type, handler),
  };
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL });
  async function dispatch(type: string, event: Event) {
    let work: Promise<unknown> | undefined;
    handlers.get(type)!({
      ...event,
      waitUntil: (p: Promise<unknown>) => {
        work = p;
      },
    });
    await work;
  }
  return { dispatch, showNotification, openWindow };
}

describe('web push service worker', () => {
  it('shows the message and opens the matching order', async () => {
    const w = worker();
    const payload = { title: 'Order delivered', body: 'See details', url: '/orders/test', tag: 'order.delivered:12' };
    await w.dispatch('push', { data: { json: () => payload } });
    expect(w.showNotification).toHaveBeenCalledWith(
      payload.title,
      expect.objectContaining({ body: payload.body, tag: payload.tag, data: { url: payload.url } }),
    );
    const close = vi.fn();
    await w.dispatch('notificationclick', { notification: { close, data: w.showNotification.mock.calls[0][1].data } });
    expect(close).toHaveBeenCalledOnce();
    expect(w.openWindow).toHaveBeenCalledWith('https://orders.test/orders/test');
  });
  it.each(['https://other.test/path', '//other.test', 'https://['])('falls back to the home page for %s', async (url) => {
    const w = worker();
    await w.dispatch('notificationclick', { notification: { close: vi.fn(), data: { url } } });
    expect(w.openWindow).toHaveBeenCalledWith('https://orders.test/');
  });
});
