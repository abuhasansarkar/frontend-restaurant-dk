import { request } from '@playwright/test';

// Seed IDs change on every reset. Resolve once before Playwright forks workers.
export default async function resolveRestaurant() {
  const api = await request.newContext({ baseURL: process.env.E2E_API_URL ?? 'http://localhost:4000' });
  try {
    const response = await api.get('/api/v1/restaurants/demo-pizzeria', { failOnStatusCode: true });
    const { id, slug } = await response.json();
    if (slug !== 'demo-pizzeria' || typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) {
      throw new Error('Expected the seeded demo-pizzeria. Check the E2E API and development seed.');
    }
    process.env.E2E_RESTAURANT_ID = id;
  } finally {
    await api.dispose();
  }
}
