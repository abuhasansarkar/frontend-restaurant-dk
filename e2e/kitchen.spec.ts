import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { API_URL, apiOf, AUTH, cancelLeftoverOrders, DEMO, hideDevOverlay, placePickupOrder, type Call } from './helpers';

/**
 * The kitchen screen (P04) and pairing a shared screen (M14 → AU06), against the live dev backend.
 * Orders are placed by the demo customer through the API and run through the kitchen's buttons; the
 * restaurant (owner) cancels and hands over from the counter, as staff would.
 *
 * Needs the demo restaurant to accept orders (normal hours 10–23); outside them the ticket test is skipped.
 */

const RID = DEMO.restaurantId;
const R = `/merchant/restaurants/${RID}`;
const SCREEN = 'E2E skærm';

type Party = { context: BrowserContext; page: Page; api: Call };

async function open(browser: import('@playwright/test').Browser, origin: string, who: 'owner' | 'customer'): Promise<Party> {
  const context = await browser.newContext({ storageState: AUTH(who), baseURL: origin });
  const page = await context.newPage();
  await hideDevOverlay(page);
  return { context, page, api: apiOf(context, origin) };
}

test.describe.serial('kitchen screen', () => {
  test.setTimeout(90_000);
  let owner: Party;
  let customer: Party;

  test.beforeAll(async ({ browser, request }, info) => {
    const r = await (await request.get(`${API_URL}/api/v1/restaurants/${DEMO.restaurantSlug}`)).json();
    test.skip(!r.status?.pickup?.acceptingOrders, 'the demo restaurant is closed right now');
    const origin = String(info.project.use.baseURL);
    owner = await open(browser, origin, 'owner');
    customer = await open(browser, origin, 'customer');
    // Leftovers: an empty cart, no `placed` orders, no cancelled tickets waiting to be acknowledged.
    const cart = await customer.api<{ groups: { lines: { id: string }[] }[] }>('GET', '/cart');
    for (const line of cart.groups.flatMap((g) => g.lines)) await customer.api('DELETE', `/cart/items/${line.id}`);
    await cancelLeftoverOrders(customer.api);
    const queue = await owner.api<{ tickets: { id: string; cancelled: boolean }[] }>('GET', `${R}/kitchen/queue`);
    for (const k of queue.tickets.filter((k) => k.cancelled)) await owner.api('POST', `${R}/kitchen/orders/${k.id}/acknowledge`);
  });

  test.afterAll(async () => {
    await owner?.context.close();
    await customer?.context.close();
  });

  const ticket = (number: string) => owner.page.locator('article', { hasText: number });

  test('a new order is cooked from the kitchen screen, and a cancelled one is acknowledged (P04)', async () => {
    const { page } = owner;
    await page.goto(`/kitchen/${RID}`);
    await expect(page.getByRole('heading', { name: /Demo Pizzeria/ })).toBeVisible({ timeout: 20_000 });

    // Live: the ticket arrives without a reload, with its allergens.
    const { order: first } = await placePickupOrder(customer.context, customer.api);
    const t1 = ticket(first.orderNumber);
    await expect(t1).toContainText('Margherita', { timeout: 15_000 });
    await expect(t1).toContainText('Gluten');
    await t1.getByRole('button', { name: /^Acceptér/ }).click();
    await t1.getByRole('button', { name: /^Start/i }).click();
    // Ticking an item off, then ready.
    await t1.locator('button[aria-pressed]').first().click();
    await expect(t1.locator('button[aria-pressed=true]')).toHaveCount(1);
    await t1.getByRole('button', { name: /^Klar/i }).click();
    await expect(t1).toContainText('Klar siden');
    expect((await owner.api<{ status: string }>('GET', `${R}/orders/${first.id}`)).status).toBe('ready');

    // The counter cancels an accepted order: the kitchen sees it and confirms.
    const { order: second } = await placePickupOrder(customer.context, customer.api);
    const t2 = ticket(second.orderNumber);
    await t2.getByRole('button', { name: /^Acceptér/ }).click({ timeout: 15_000 });
    await expect(t2.getByRole('button', { name: /^Start/i })).toBeVisible();
    const accepted = await owner.api<{ version: number }>('GET', `${R}/orders/${second.id}`);
    await owner.api('POST', `${R}/orders/${second.id}/status`, { to: 'cancelled_by_restaurant', reason: 'kitchen_problem', version: accepted.version });
    await expect(t2).toContainText(/annulleret/i);
    await t2.getByRole('button', { name: /^Set/ }).click();
    await expect(t2).toHaveCount(0);

    // Handed over at the counter: the ticket leaves the screen.
    const ready = await owner.api<{ version: number }>('GET', `${R}/orders/${first.id}`);
    await owner.api('POST', `${R}/orders/${first.id}/status`, { to: 'picked_up', version: ready.version });
    await expect(t1).toHaveCount(0);
  });

  test('a shared screen is paired with a code, then its access is removed (M14, AU06)', async ({ browser }, info) => {
    // Kitchen screens are listed with the team.
    const screens = async () => (await owner.api<{ devices: { id: string; name: string }[] }>('GET', `${R}/staff`)).devices.filter((d) => d.name === SCREEN);
    for (const d of await screens()) await owner.api('DELETE', `${R}/devices/${d.id}`);

    const { page } = owner;
    await page.goto(`/merchant/${RID}/settings/devices`);
    await page.getByRole('button', { name: 'Tilknyt skærm' }).first().click();
    await page.getByLabel('Navn på skærmen').fill(SCREEN);
    await page.getByRole('button', { name: 'Lav kode' }).click();
    const dialog = page.getByRole('dialog', { name: `Tilknyt ${SCREEN}` });
    await expect(dialog).toBeVisible();
    // The code is read out one character at a time for screen readers: "A B C …".
    const code = ((await dialog.locator('p.tnum .sr-only').textContent()) ?? '').replace(/\s/g, '');
    expect(code).toMatch(/^[A-Z0-9]{6,}$/);

    // A fresh browser, signed in as nobody, pairs with the code and opens the kitchen screen.
    const screen = await browser.newContext({ baseURL: String(info.project.use.baseURL) });
    try {
      const device = await screen.newPage();
      await device.goto('/device/pair');
      const boxes = device.getByRole('group', { name: 'Kode' }).getByRole('textbox');
      await expect(boxes).toHaveCount(code.length);
      // The last character submits the code on its own.
      for (const [i, char] of [...code].entries()) await boxes.nth(i).fill(char);
      await expect(device).toHaveURL(new RegExp(`/kitchen/${RID}$`), { timeout: 20_000 });
      await expect(device.getByRole('heading', { name: /Demo Pizzeria/ })).toBeVisible({ timeout: 20_000 });

      // The owner's dialog sees the pairing, and the list shows the screen as paired.
      await expect(page.getByRole('dialog', { name: `${SCREEN} er tilknyttet` })).toBeVisible({ timeout: 20_000 });
      await page.getByRole('dialog').getByRole('button', { name: 'Luk' }).first().click();
      await page.getByRole('button', { name: `Fjern adgang for ${SCREEN}` }).click();
      await page
        .getByRole('dialog', { name: `Fjern adgang for ${SCREEN}?` })
        .getByRole('button', { name: 'Fjern adgang' })
        .click();
      await expect(page.getByRole('button', { name: `Fjern adgang for ${SCREEN}` })).toHaveCount(0);
      await expect.poll(screens).toEqual([]);
    } finally {
      await screen.close();
    }
  });
});
