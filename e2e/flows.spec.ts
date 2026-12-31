import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { API_URL, apiOf, AUTH, cancelLeftoverOrders, DEMO, placePickupOrder, setDemoAddress, type Call } from './helpers';

/**
 * Full flows across roles, against the live dev backend (no stubs):
 * a customer orders for delivery → the restaurant accepts and cooks → dispatch assigns the driver →
 * the driver delivers and collects cash → the shift is reconciled → support finds the order and
 * opens a complaint about it.
 *
 * Needs the demo restaurant to accept orders (normal hours 10–23); outside them the flow is skipped.
 */

const RID = DEMO.restaurantId;

/** "227,00 kr." as the app writes it (no-break spaces normalised). */
const kr = (ore: number) => `${(ore / 100).toFixed(2).replace('.', ',')} kr.`;
const amount = (ore: number) => (ore / 100).toFixed(2).replace('.', ',');

interface Order {
  id: string;
  orderNumber: string;
  totalOre: number;
}

test.describe.serial('delivery order, end to end', () => {
  test.setTimeout(120_000);

  let browser: Browser;
  let origin: string;
  const ctx: Record<'customer' | 'owner' | 'driver', { context: BrowserContext; page: Page; api: Call }> = {} as never;
  let checkoutId: string;
  let order: Order;

  test.beforeAll(async ({ browser: b, request }, info) => {
    const r = await (await request.get(`${API_URL}/api/v1/restaurants/${DEMO.restaurantSlug}`)).json();
    test.skip(!r.status?.delivery?.acceptingOrders, 'the demo restaurant is closed right now');
    browser = b;
    origin = String(info.project.use.baseURL);
    for (const who of ['customer', 'owner', 'driver'] as const) {
      const context = await browser.newContext({
        storageState: AUTH(who),
        baseURL: origin,
        ...(who === 'driver' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {}),
      });
      ctx[who] = { context, page: await context.newPage(), api: apiOf(context, origin) };
    }

    // Leftovers from earlier runs: an empty cart, no open driver shift, no shift waiting for reconciliation.
    const cart = await ctx.customer.api<{ groups: { lines: { id: string }[] }[] }>('GET', '/cart');
    for (const line of cart.groups.flatMap((g) => g.lines)) await ctx.customer.api('DELETE', `/cart/items/${line.id}`);
    await cancelLeftoverOrders(ctx.customer.api);
    // A run that stopped half-way leaves the driver with tasks, and a shift can't end with tasks.
    type Task = { id: string; status: string; version: number; order: { id: string }; restaurant: { id: string } };
    for (const task of (await ctx.driver.api<{ items: Task[] }>('GET', '/delivery/tasks?status=active')).items) {
      // The demo driver also drives for another restaurant; those tasks are none of this test's business.
      if (task.restaurant.id !== RID) continue;
      if (task.status === 'assigned' || task.status === 'accepted') {
        await ctx.owner.api('POST', `/merchant/restaurants/${RID}/orders/${task.order.id}/unassign`);
        continue;
      }
      let version = task.version;
      if (task.status === 'picked_up') version = (await ctx.driver.api<Task>('POST', `/delivery/tasks/${task.id}/out-for-delivery`, { version })).version;
      await ctx.driver.api('POST', `/delivery/tasks/${task.id}/fail`, { reason: 'other', note: 'E2E: oprydning', version });
      await ctx.owner.api('POST', `/merchant/restaurants/${RID}/orders/${task.order.id}/delivery-close`, {});
    }
    const shifts = await ctx.driver.api<{ items: { id: string; restaurantId: string }[] }>('GET', '/delivery/shifts/current');
    for (const s of shifts.items.filter((x) => x.restaurantId === RID)) await ctx.driver.api('POST', `/delivery/shifts/${s.id}/end`, {});
    const waiting = await ctx.owner.api<{ items: { id: string; cash: { expectedOre: number } }[] }>(
      'GET',
      `/merchant/restaurants/${RID}/shifts?status=to_reconcile`,
    );
    for (const s of waiting.items)
      await ctx.owner.api('POST', `/merchant/restaurants/${RID}/shifts/${s.id}/reconcile`, { handedInCashOre: s.cash.expectedOre, note: 'E2E: oprydning' });
  });

  test.afterAll(async () => {
    for (const c of Object.values(ctx)) await c.context.close();
  });

  test('the driver starts a shift', async () => {
    const { page } = ctx.driver;
    await page.goto('/delivery/shift');
    // The demo driver works for two restaurants: pick the one the order comes from.
    await expect(page.getByRole('button', { name: 'Start vagt' })).toBeEnabled();
    const select = page.getByLabel('Restaurant');
    if (await select.count()) await select.selectOption({ label: 'Demo Pizzeria' });
    await page.getByRole('button', { name: 'Start vagt' }).click();
    await expect(page.locator('section', { hasText: 'Demo Pizzeria · siden kl.' })).toBeVisible();
  });

  test('the customer orders a pizza for delivery, paying at the door', async () => {
    const { page } = ctx.customer;
    await setDemoAddress(page);
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    await page.locator('section[id^="cat-"] button[aria-haspopup=dialog]', { hasText: 'Margherita' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Hvidløg').click();
    // Two pizzas: one alone is just under the restaurant's minimum order.
    await dialog.getByRole('button', { name: 'Én mere' }).click();
    await dialog.getByRole('button', { name: /^Læg i kurv/ }).click();
    await expect(dialog).toBeHidden();

    await page.goto('/checkout');
    await expect(page.getByText(/I alt hos Demo Pizzeria/)).toBeVisible({ timeout: 20_000 });
    await page.getByRole('radio', { name: /Betal ved levering/ }).check();
    const place = page.getByRole('button', { name: /^Placér/ });
    await expect(place).toBeEnabled({ timeout: 20_000 });
    // Simulate a response lost after the backend has committed the order.
    let committed = '';
    await page.route(
      '**/api/v1/checkouts',
      async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        const response = await route.fetch();
        expect(response.status()).toBe(201);
        committed = (await response.json()).id;
        await route.abort('connectionreset');
      },
      { times: 1 },
    );
    await place.click();

    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 20_000 });
    await expect(page.getByText('Modtaget').first()).toBeVisible();
    checkoutId = page.url().split('/').pop()!;
    expect(checkoutId).toBe(committed);
    const checkout = await ctx.customer.api<{ orders: Order[] }>('GET', `/checkouts/${checkoutId}`);
    order = checkout.orders[0]!;
    expect(order.orderNumber).toBeTruthy();
  });

  test('the restaurant accepts it live, cooks it and marks it ready', async () => {
    const { page } = ctx.owner;
    await page.goto(`/merchant/${RID}/orders`);
    const ticket = page.locator('article', { hasText: order.orderNumber });
    await expect(page.locator('#col-new').getByText(order.orderNumber)).toBeVisible({ timeout: 15_000 });
    await ticket.getByRole('button', { name: /^Acceptér/ }).click();
    await expect(page.locator('#col-inProgress').getByText(order.orderNumber)).toBeVisible();
    await ticket.getByRole('button', { name: 'Start tilberedning' }).click();
    await ticket.getByRole('button', { name: 'Klar', exact: true }).click();
    await expect(page.locator('#col-ready').getByText(order.orderNumber)).toBeVisible();
  });

  test('the customer sees the progress', async () => {
    const { page } = ctx.customer;
    await page.reload();
    await expect(page.getByText(order.orderNumber).first()).toBeVisible();
    await expect(page.getByText(/Klar|klar til/).first()).toBeVisible();
  });

  test('dispatch assigns the driver', async () => {
    const { page } = ctx.owner;
    await page.goto(`/merchant/${RID}/deliveries`);
    const unassigned = page.locator('section[aria-labelledby=group-unassigned]');
    const card = unassigned.locator('article', { hasText: order.orderNumber });
    await expect(card).toBeVisible({ timeout: 15_000 });
    expect((await card.innerText()).replace(/ /g, ' ')).toContain(`${kr(order.totalOre)} opkræves ved døren`);
    await card.getByRole('button', { name: 'Tildel chauffør' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^Driver/ })
      .click();
    await expect(page.locator('section[aria-labelledby=group-active]').getByText(order.orderNumber)).toBeVisible();
  });

  test('the driver delivers and collects the exact amount in cash', async () => {
    const { page } = ctx.driver;
    await page.goto('/delivery');
    const card = page.locator('article', { hasText: order.orderNumber });
    await card.getByRole('button', { name: 'Acceptér' }).click();
    await expect(page.getByText(`${order.orderNumber} accepteret`)).toBeVisible();
    await card
      .getByRole('link', { name: 'Åbn levering' })
      .or(card.getByRole('button', { name: 'Åbn levering' }))
      .click();
    await expect(page).toHaveURL(/\/delivery\/task\//);
    await page.getByRole('button', { name: 'Hentet' }).click();
    await expect(page.getByText('Markeret som hentet')).toBeVisible();
    // The message leaves the next step free, so the driver needn't wait for it to go away.
    await page.getByRole('button', { name: 'På vej' }).click({ trial: true, timeout: 2_500 });
    await page.getByRole('button', { name: 'På vej' }).click();
    await expect(page.getByText('Du er på vej')).toBeVisible();
    await page.getByRole('link', { name: 'Leveret' }).click({ trial: true, timeout: 2_500 });
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ latitude: 55.67, longitude: 12.56, accuracy: 8 });
    const gps = page.waitForResponse((r) => r.url().endsWith('/location') && r.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Del position' }).click();
    expect((await gps).status()).toBe(204);
    await expect(ctx.customer.page.getByText('Budets position').first()).toBeVisible({ timeout: 24000 });
    await page.getByRole('link', { name: 'Leveret' }).click();

    await expect(page).toHaveURL(/\/complete$/);
    await page.getByRole('button', { name: 'Præcist' }).click();
    await expect(page.getByLabel('Modtaget')).toHaveValue(amount(order.totalOre));
    // F33: the customer's code is needed; a wrong one is refused and counted.
    const confirm = page.getByRole('button', { name: 'Bekræft levering' });
    await confirm.click();
    await expect(page.getByText('Skriv kundens 4-cifrede kode.')).toBeVisible();
    const { deliveryPin } = (await ctx.customer.api<{ orders: { deliveryPin: string }[] }>('GET', `/checkouts/${checkoutId}`)).orders[0]!;
    await expect(ctx.customer.page.getByText(deliveryPin, { exact: true })).toBeVisible();
    const code = page.locator('input[autocomplete=one-time-code]').first();
    await code.fill(deliveryPin === '1234' ? '4321' : '1234');
    await confirm.click();
    await expect(page.getByText('Koden passer ikke til ordren. 4 forsøg tilbage.')).toBeVisible();
    await code.fill(deliveryPin);
    await confirm.click();
    await expect(page).toHaveURL(/\/delivery$/, { timeout: 15_000 });
    await expect(page.locator('article', { hasText: order.orderNumber })).toHaveCount(0);
  });

  test('the customer sees it delivered', async () => {
    const { page } = ctx.customer;
    await page.reload();
    await expect(page.getByText('Leveret').first()).toBeVisible({ timeout: 15_000 });
  });

  test('the driver ends the shift and the restaurant reconciles the cash', async () => {
    const driver = ctx.driver.page;
    await driver.goto('/delivery/shift');
    await driver.locator('section', { hasText: 'Demo Pizzeria · siden' }).getByRole('button', { name: 'Slut vagt' }).click();
    await driver.getByRole('dialog').getByRole('button', { name: 'Slut vagt' }).click();
    await expect(driver.getByText('Vagten er slut')).toBeVisible();

    const { page, api } = ctx.owner;
    await page.goto(`/merchant/${RID}/deliveries/cash`);
    await page.locator('main tbody th button', { hasText: 'Driver' }).first().click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText(order.orderNumber);
    await page.locator('#handed-in').fill(amount(order.totalOre));
    await sheet.getByRole('button', { name: 'Godkend og lås' }).click();
    await page.getByRole('dialog').last().getByRole('button', { name: 'Godkend og lås' }).click();
    await expect(page.getByText('er afstemt og låst').first()).toBeVisible();

    const detail = await api<{ status: string; payment: { status: string } }>('GET', `/merchant/restaurants/${RID}/orders/${order.id}`);
    expect(detail.status).toBe('completed');
    expect(detail.payment.status).toBe('paid');
  });

  test('support finds the order and opens a complaint about it', async () => {
    const context = await browser.newContext({ storageState: AUTH('support'), baseURL: origin });
    const page = await context.newPage();
    try {
      await page.goto(`/admin/search?q=${encodeURIComponent(order.orderNumber)}`);
      await page
        .getByRole('link', { name: new RegExp(order.orderNumber) })
        .first()
        .click();
      await expect(page).toHaveURL(/\/admin\/orders\//);
      await expect(page.getByText('Tidslinje')).toBeVisible();
      await expect(page.getByText('Demo Pizzeria').first()).toBeVisible();

      await page.getByRole('link', { name: 'Ny klage' }).click();
      const form = page.getByRole('dialog');
      await form.getByLabel('Emne').fill('E2E: pizzaen var kold');
      await form.getByLabel('Hvad kunden sagde').fill('Pizzaen var kold ved levering.');
      await form.getByRole('button', { name: 'Opret klage' }).click();
      await expect(page).toHaveURL(/\/admin\/complaints\/[0-9a-f-]{36}$/);
      await expect(page.getByText('E2E: pizzaen var kold').first()).toBeVisible();

      await page.getByLabel('Løsning').fill('Kunden fik en ny pizza.');
      await page.getByRole('button', { name: 'Markér som løst' }).click();
      await expect(page.getByRole('button', { name: 'Genåbn sagen' })).toBeVisible();
    } finally {
      await context.close();
    }
  });
});

test.describe.serial('pickup order paid at the counter, and a rejected order', () => {
  test.setTimeout(90_000);

  let customer: { context: BrowserContext; page: Page; api: Call };
  let owner: { context: BrowserContext; page: Page; api: Call };
  let paid: Order;
  let paidCheckout: string;
  let rejected: Order;
  let rejectedCheckout: string;

  test.beforeAll(async ({ browser, request }, info) => {
    const r = await (await request.get(`${API_URL}/api/v1/restaurants/${DEMO.restaurantSlug}`)).json();
    test.skip(!r.status?.pickup?.acceptingOrders && !r.status?.delivery?.acceptingOrders, 'the demo restaurant is closed right now');
    const origin = String(info.project.use.baseURL);
    const open = async (who: string) => {
      const context = await browser.newContext({ storageState: AUTH(who), baseURL: origin });
      return { context, page: await context.newPage(), api: apiOf(context, origin) };
    };
    customer = await open('customer');
    owner = await open('owner');
    const cart = await customer.api<{ groups: { lines: { id: string }[] }[] }>('GET', '/cart');
    for (const line of cart.groups.flatMap((g) => g.lines)) await customer.api('DELETE', `/cart/items/${line.id}`);
    await cancelLeftoverOrders(customer.api);
  });

  test.afterAll(async () => {
    await customer?.context.close();
    await owner?.context.close();
  });

  test('a new order appears on the live board without a reload', async () => {
    await owner.page.goto(`/merchant/${RID}/orders`);
    await expect(owner.page.locator('#col-new')).toBeVisible();
    ({ order: paid, checkoutId: paidCheckout } = await placePickupOrder(customer.context, customer.api));
    await expect(owner.page.locator('#col-new').getByText(paid.orderNumber)).toBeVisible({ timeout: 15_000 });
  });

  test('the counter takes payment and hands it over', async () => {
    const { page, api } = owner;
    const ticket = page.locator('article', { hasText: paid.orderNumber });
    await ticket.getByRole('button', { name: /^Acceptér/ }).click();
    await ticket.getByRole('button', { name: 'Start tilberedning' }).click();
    await ticket.getByRole('button', { name: 'Klar', exact: true }).click();
    await expect(page.locator('#col-ready').getByText(paid.orderNumber)).toBeVisible();
    await ticket.getByRole('button', { name: 'Betaling og udlevering' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('Til betaling');
    await sheet.getByRole('button', { name: 'Betaling og udlevering' }).click();
    await expect(page.locator('main article', { hasText: paid.orderNumber })).toHaveCount(0);

    const detail = await api<{ status: string; payment: { status: string } }>('GET', `/merchant/restaurants/${RID}/orders/${paid.id}`);
    expect(detail.status).toBe('completed');
    expect(detail.payment.status).toBe('paid');
  });

  test('a refund records how the money went back (P07)', async () => {
    const { page, api } = owner;
    await page.goto(`/merchant/${RID}/orders/${paid.id}`);
    await page.getByRole('button', { name: 'Refundér' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Årsag').selectOption('quality');
    await dialog.getByLabel('MobilePay').check();
    await dialog.getByRole('button', { name: 'Registrér refundering' }).click();
    await expect(page.getByText('er registreret som refunderet')).toBeVisible();

    const detail = await api<{ refunds: { method: string | null; reason: string }[] }>('GET', `/merchant/restaurants/${RID}/orders/${paid.id}`);
    expect(detail.refunds.at(-1)).toMatchObject({ method: 'mobilepay', reason: 'Kvalitet' });
  });

  test('the customer reports a problem with the order (C11)', async () => {
    const { page, api } = customer;
    await page.goto(`/orders/${paidCheckout}`);
    await page.getByRole('button', { name: 'Rapportér et problem' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('link', { name: /\d/ })).toBeVisible(); // the restaurant's phone comes first
    await dialog.getByRole('button', { name: 'Send' }).click();
    await expect(dialog).toContainText('Vælg en kategori.');
    await dialog.getByRole('radio', { name: 'Kvalitet' }).click();
    await dialog.getByLabel('Beskriv problemet').fill('E2E: pizzaen var kold.');
    await dialog.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText('Tak, vi har modtaget din henvendelse')).toBeVisible();
    await expect(page.getByText('Du rapporterede et problem')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Rapportér et problem' })).toHaveCount(0);

    const reports = await api<{ items: { category: string; status: string }[] }>('GET', `/orders/${paid.id}/complaints`);
    expect(reports.items[0]).toMatchObject({ category: 'quality', status: 'open' });
  });

  test('a rejection needs a reason, and the customer is told', async () => {
    const { page, api } = owner;
    await page.goto(`/merchant/${RID}/orders`); // the refund test left the order detail open
    await expect(page.locator('#col-new')).toBeVisible();
    ({ order: rejected, checkoutId: rejectedCheckout } = await placePickupOrder(customer.context, customer.api));
    const ticket = page.locator('article', { hasText: rejected.orderNumber });
    await expect(ticket).toBeVisible({ timeout: 15_000 });
    await ticket.getByRole('button', { name: 'Afvis' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Afvis' }).click();
    await expect(dialog).toContainText('Vælg en årsag.');
    await dialog.getByText('For travlt').click();
    await dialog.getByRole('button', { name: 'Afvis' }).click();
    await expect(page.getByText(`${rejected.orderNumber} er afvist`)).toBeVisible();

    const detail = await api<{ status: string; cancelReason: string }>('GET', `/merchant/restaurants/${RID}/orders/${rejected.id}`);
    expect(detail).toMatchObject({ status: 'rejected', cancelReason: 'too_busy' });

    await customer.page.goto(`/orders/${rejectedCheckout}`);
    await expect(customer.page.getByText('Afvist').first()).toBeVisible({ timeout: 15_000 });
  });
});
