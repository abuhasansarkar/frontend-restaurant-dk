import { join } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  API_URL,
  apiOf,
  AUTH,
  cancelLeftoverOrders,
  DEMO,
  expectAccessible,
  hideDevOverlay,
  placePickupOrder,
  setDemoAddress,
  waitForRequestQuota,
  type Call,
  type PlacedOrder,
} from './helpers';

/**
 * F31–F41 in the browser, against the live dev backend: group order, chat, order changes, stamp
 * cards, age limits, complaint photos, profile changes and the all-restaurants report.
 * Settings and dishes changed here are put back.
 */

const RID = DEMO.restaurantId;
const R = `/merchant/restaurants/${RID}`;
const MAILPIT = process.env.E2E_MAILPIT_URL ?? 'http://localhost:18025';
const PHOTO = join(__dirname, 'fixtures', 'dish.png');

type Who = { context: BrowserContext; page: Page; api: Call };
type Loyalty = { program: { version: number } | null };
type Checkout = { orders: { id: string; status: string; items: { forName: string | null }[]; changes: unknown[]; unreadMessages: number }[] };

const who = {} as Record<'customer' | 'owner' | 'super', Who>;

test.beforeAll(async ({ browser, request }, info) => {
  const r = await (await request.get(`${API_URL}/api/v1/restaurants/${DEMO.restaurantSlug}`)).json();
  test.skip(!r.status?.delivery?.acceptingOrders, 'the demo restaurant is closed right now');
  const origin = String(info.project.use.baseURL);
  for (const name of ['customer', 'owner', 'super'] as const) {
    const context = await browser.newContext({ storageState: AUTH(name), baseURL: origin });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    await hideDevOverlay(page);
    // Routing switches the browser's cache off: menus and settings change under these tests.
    await context.route('**/api/v1/**', (route) => route.continue());
    who[name] = { context, page, api: apiOf(context, origin) };
  }
  await emptyCart();
  await cancelLeftoverOrders(who.customer.api);
});

test.beforeEach(async () => {
  test.setTimeout(150_000); // may wait a minute for the rate limit
  await waitForRequestQuota(who.customer.context, 120);
});

test.afterAll(async () => {
  for (const w of Object.values(who)) await w.context.close();
});

async function emptyCart() {
  const { api } = who.customer;
  await api('DELETE', `/cart/restaurants/${RID}/group`).catch(() => undefined);
  const cart = await api<{ groups: { lines: { id: string }[] }[] }>('GET', '/cart');
  for (const line of cart.groups.flatMap((g) => g.lines)) await api('DELETE', `/cart/items/${line.id}`).catch(() => undefined);
}

/** The restaurant finishes a pickup order: accepted, cooked, paid and handed over. */
async function finish(order: PlacedOrder, extra: Record<string, unknown> = {}) {
  const { api } = who.owner;
  type O = { version: number };
  const path = `${R}/orders/${order.id}`;
  let { version } = await api<O>('GET', path);
  ({ version } = await api<O>('POST', `${path}/accept`, { prepMinutes: 15, version }));
  ({ version } = await api<O>('POST', `${path}/status`, { to: 'preparing', version }));
  await api<O>('POST', `${path}/status`, { to: 'ready', version });
  const { payment } = await api<{ payment: { amountDueOre: number } }>('GET', path);
  await api('POST', `${path}/mark-paid`, { method: 'cash', amountOre: payment.amountDueOre });
  ({ version } = await api<O>('GET', path));
  await api('POST', `${path}/status`, { to: 'picked_up', version, ...extra });
}

test.describe.serial('group order (F39), chat (F38) and order changes (F34)', () => {
  let guest: { context: BrowserContext; page: Page };
  let link: string;
  let checkoutId: string;
  let orderId: string;

  test.beforeAll(async ({ browser }, info) => {
    const context = await browser.newContext({
      baseURL: String(info.project.use.baseURL),
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    guest = { context, page: await context.newPage() };
    guest.page.setDefaultTimeout(20_000);
    await hideDevOverlay(guest.page);
  });
  test.afterAll(async () => {
    await guest?.context.close();
    await emptyCart();
  });

  test('the host shares a link and a guest without an account adds food', async () => {
    const { page } = who.customer;
    await setDemoAddress(page);
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    await page.getByRole('button', { name: 'Bestil sammen' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Dit navn').fill('Vært');
    await dialog.getByRole('button', { name: 'Lav link' }).click();
    link = await dialog.getByLabel('Link til de andre').inputValue();
    expect(link).toContain('/group/');
    await expectAccessible(page);
    // Nobody has chosen anything yet: the cart still leads back to the group order.
    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: 'Demo Pizzeria' })).toBeVisible();
    await page.getByRole('button', { name: 'Fællesordre (1)' }).click();
    await expect(page.getByRole('dialog').getByLabel('Link til de andre')).toHaveValue(link);

    await guest.page.goto(link);
    await expect(guest.page.getByRole('heading', { name: 'Vært bestiller hos Demo Pizzeria' })).toBeVisible();
    await guest.page.getByRole('button', { name: 'Vælg min mad' }).click();
    await expect(guest.page.getByText('Feltet skal udfyldes').or(guest.page.locator('[aria-invalid=true]')).first()).toBeVisible();
    await guest.page.getByLabel('Dit navn').fill('Bo');
    await guest.page.getByRole('button', { name: 'Vælg min mad' }).click();
    await guest.page.locator('section[id^="cat-"] button[aria-haspopup=dialog]', { hasText: 'Margherita' }).click();
    const item = guest.page.getByRole('dialog');
    await item.getByText('Hvidløg').click();
    await item.getByRole('button', { name: 'Én mere' }).click();
    await item.getByRole('button', { name: /^Læg i kurv/ }).click();
    await expect(item).toBeHidden();
    await expect(guest.page.locator('aside').getByText('Margherita').first()).toBeVisible();
    await expectAccessible(guest.page);
  });

  test('the host sees who ordered what, closes the list and checks out', async () => {
    const { page, api } = who.customer;
    await page.goto('/cart');
    await expect(page.getByText('Til Bo').first()).toBeVisible();
    await page.goto('/checkout');
    await expect(page.getByText('Andre kan stadig tilføje mad til denne ordre.')).toBeVisible();
    await page.getByRole('button', { name: 'Luk listen' }).click();
    await expect(page.getByText('Andre kan stadig tilføje mad til denne ordre.')).toBeHidden();
    await guest.page.reload();
    await expect(guest.page.getByText('Listen er lukket').first()).toBeVisible();

    await page.getByRole('radio', { name: /Betal ved levering/ }).check();
    const place = page.getByRole('button', { name: /^Placér/ });
    await expect(place).toBeEnabled({ timeout: 20_000 });
    await place.click();
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 20_000 });
    checkoutId = page.url().split('/').pop()!;
    const { orders } = await api<Checkout>('GET', `/checkouts/${checkoutId}`);
    orderId = orders[0]!.id;
    expect(orders[0]!.items.map((i) => i.forName)).toEqual(['Bo']);
    await expect(page.getByText('Din kode til buddet')).toBeVisible();
    await guest.page.reload();
    await expect(guest.page.getByText('Fællesordren er lukket').first()).toBeVisible();
  });

  test('the customer writes, the restaurant answers, live on both sides', async () => {
    const { page } = who.customer;
    const owner = who.owner.page;
    await owner.goto(`/merchant/${RID}/orders/${orderId}`);
    await expect(owner.getByText('Til Bo')).toBeVisible();
    await page.getByRole('button', { name: 'Beskeder' }).click();
    const mine = page.getByRole('dialog');
    await mine.getByLabel('Besked', { exact: true }).fill('Ring på hos Hansen, tak.');
    await mine.getByRole('button', { name: 'Send' }).click();
    await expect(mine.getByText('Ring på hos Hansen, tak.')).toBeVisible();

    const button = owner.getByRole('button', { name: /Beskeder.*1/ });
    await expect(button).toBeVisible();
    await button.click();
    const theirs = owner.getByRole('dialog');
    await expect(theirs.getByText('Ring på hos Hansen, tak.')).toBeVisible();
    await theirs.getByLabel('Besked', { exact: true }).fill('Det gør vi.');
    await theirs.getByRole('button', { name: 'Send' }).click();
    await expect(mine.getByText('Det gør vi.')).toBeVisible();
    await expectAccessible(page);
    await page.keyboard.press('Escape');
    await owner.keyboard.press('Escape');
    await expect(owner.getByRole('button', { name: 'Beskeder', exact: true })).toBeVisible();
  });

  test('the restaurant lowers the order and the customer sees it', async () => {
    const owner = who.owner.page;
    await owner.getByRole('button', { name: 'Ret ordren' }).click();
    const sheet = owner.getByRole('dialog');
    await sheet.getByLabel(/Hvad skal der ske med Margherita/).selectOption({ label: 'Fjern fra ordren' });
    await sheet.getByRole('button', { name: 'Gem ændringen' }).click();
    await expect(sheet.getByText('Der skal være mindst én ret tilbage', { exact: false })).toBeVisible();
    await sheet.getByLabel(/Hvad skal der ske med Margherita/).selectOption({ label: 'Kun 1 stk.' });
    await expect(sheet.getByText(/Kunden betaler ca\./)).toBeVisible();
    await expectAccessible(owner);
    await sheet.getByRole('button', { name: 'Gem ændringen' }).click();
    await expect(sheet).toBeHidden();
    await expect(owner.getByText('Margherita: 1 i stedet for 2')).toBeVisible();
    const customer = who.customer.page;
    await expect(customer.getByText('Restauranten har ændret din ordre')).toBeVisible();
    await expect(customer.getByText('Margherita: 1 i stedet for 2')).toBeVisible();

    // A replacement needs the customer's yes.
    await owner.getByRole('button', { name: 'Ret ordren' }).click();
    await sheet.getByLabel(/Hvad skal der ske med Margherita/).selectOption({ label: 'Byt til en anden ret' });
    await sheet.getByRole('button', { name: 'Gem ændringen' }).click();
    await expect(sheet.getByText('Spørg kunden først, og sæt kryds.')).toBeVisible();
    await sheet.getByRole('checkbox').check();
    await sheet.getByRole('button', { name: 'Gem ændringen' }).click();
    await expect(sheet).toBeHidden();
    await expect(owner.getByText(/Margherita byttet til/)).toBeVisible();
    await expect(customer.getByText(/Margherita er byttet til/)).toBeVisible();
    await customer
      .getByRole('button', { name: /^Annull/ })
      .first()
      .waitFor();
    await who.customer.api('POST', `/orders/${orderId}/cancel`, {});
  });
});

test.describe.serial('stamp card (F40)', () => {
  test.afterAll(async () => {
    const { program } = await who.owner.api<Loyalty>('GET', `${R}/loyalty`);
    if (program)
      await who.owner.api('PUT', `${R}/loyalty`, {
        version: program.version,
        active: false,
        ordersRequired: 10,
        minOrderOre: 0,
        rewardType: 'fixed',
        rewardAmountOre: 3000,
        rewardValidDays: 90,
      });
  });

  test('the owner turns it on, customers see it, and a full card gives a discount', async () => {
    const owner = who.owner.page;
    await owner.goto(`/merchant/${RID}/marketing/loyalty`);
    await expect(owner.getByRole('heading', { name: 'Stempelkort', level: 1 })).toBeVisible();
    const active = owner.getByRole('switch', { name: /Brug stempelkort/ });
    if ((await active.getAttribute('aria-checked')) !== 'true') await active.click();
    await owner.getByLabel('Antal ordrer til en rabat').fill('1');
    await owner.getByRole('textbox', { name: 'Beløb' }).fill('30');
    await owner.getByRole('button', { name: 'Gem' }).click();
    await expect(owner.getByText('Skriv et helt tal fra 2 til 50.')).toBeVisible();
    await owner.getByLabel('Antal ordrer til en rabat').fill('2');
    await expect(owner.getByText(/efter 2 ordrer får du 30,00.kr\. rabat/)).toBeVisible();
    await owner.getByRole('button', { name: 'Gem' }).click();
    await expect(owner.getByText('Stempelkortet er gemt og slået til.')).toBeVisible();
    await expectAccessible(owner);

    const { page, api, context } = who.customer;
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    await expect(page.getByText(/Stempelkort: efter 2 ordrer/)).toBeVisible();

    type Rewards = { rewards: { restaurant: { id: string } }[]; cards: { restaurant: { id: string }; stamps: number }[] };
    const mine = async () => (await api<Rewards>('GET', '/me/rewards')).rewards.filter((x) => x.restaurant.id === RID).length;
    const before = await mine();
    for (let i = 0; i < 2 && (await mine()) === before; i++) await finish((await placePickupOrder(context, api)).order);
    await expect.poll(mine, { timeout: 20_000 }).toBeGreaterThan(before);

    await page.goto('/account/rewards');
    await expect(page.getByRole('heading', { name: 'Klar til brug' })).toBeVisible();
    await expect(page.getByText(/30,00.kr\. rabat/).first()).toBeVisible();
    await expectAccessible(page);
    await page.goto('/account');
    await expect(page.getByText(/rabat(ter)? klar/)).toBeVisible();

    // The reward is one tap in the checkout.
    const menu = await api<{
      categories: { items: { id: string; nameDa: string; variants: { id: string }[]; modifierGroups: { minSelect: number; options: { id: string }[] }[] }[] }[];
    }>('GET', `/restaurants/${DEMO.restaurantSlug}/menu`);
    const pizza = menu.categories.flatMap((c) => c.items).find((i) => i.nameDa === 'Margherita')!;
    await api('POST', '/cart/items', {
      itemId: pizza.id,
      variantId: pizza.variants[0]?.id,
      optionIds: pizza.modifierGroups.filter((g) => g.minSelect).map((g) => g.options[0]!.id),
      qty: 2,
    });
    await page.goto('/checkout');
    await page
      .getByRole('button', { name: /^Brug stempelkort/ })
      .first()
      .click();
    await expect(page.getByText(/−\s?30,00/).first()).toBeVisible();
    await emptyCart();
  });
});

test.describe.serial('age limit (F37)', () => {
  let itemId: string | undefined;
  type Setting = { key: string; version: number; value: number };
  const KEY = 'orders.age_restricted_enabled';
  const setOrdering = async (value: number | null) => {
    const { api } = who.super;
    const settings = await api<{ items: Setting[] } | Setting[]>('GET', '/admin/settings');
    const s = (Array.isArray(settings) ? settings : settings.items).find((x) => x.key === KEY)!;
    if (s.value !== (value ?? 0)) await api('PUT', `/admin/settings/${KEY}`, { value, version: s.version, reason: 'E2E: test af aldersgrænse' });
  };

  test.afterAll(async () => {
    await emptyCart();
    if (itemId) await who.owner.api('DELETE', `${R}/menu/items/${itemId}`);
    await setOrdering(null);
  });

  test('off: shown on the menu, not sold online; on: a tick at checkout and ID at the counter', async () => {
    const owner = who.owner;
    const menu = await owner.api<{ categories: { id: string }[] }>('GET', `${R}/menu`);
    ({ id: itemId } = await owner.api<{ id: string }>('POST', `${R}/menu/items`, {
      categoryId: menu.categories[0]!.id,
      nameDa: 'E2E Øl',
      basePriceOre: 20_000,
      minAge: 16,
      allergens: { items: [{ code: 'gluten', level: 'contains' }], confirmedNone: false },
    }));
    await setOrdering(null);
    await owner.page.goto(`/merchant/${RID}/menu/items/${itemId}`);
    await expect(owner.page.getByLabel('Aldersgrænse')).toHaveValue('16');
    await expect(owner.page.getByText('Varer med aldersgrænse kan ikke bestilles online endnu.', { exact: false })).toBeVisible();

    const { page, api } = who.customer;
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    const card = page.locator('section[id^="cat-"] button[aria-haspopup=dialog]', { hasText: 'E2E Øl' });
    await expect(card.getByText('16+')).toBeVisible();
    await card.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('kan kun købes i restauranten', { exact: false })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /^Læg i kurv/ })).toBeDisabled();

    await setOrdering(1);
    await expect
      .poll(async () => (await api<{ ageRestrictedOrdering: boolean }>('GET', '/status')).ageRestrictedOrdering, { timeout: 70_000, intervals: [2_000] })
      .toBe(true);
    await page.reload();
    await card.click();
    await expect(dialog.getByText('Vis gyldigt ID', { exact: false })).toBeVisible();
    await dialog.getByRole('button', { name: /^Læg i kurv/ }).click();
    await expect(dialog).toBeHidden();
    await api('PUT', `/cart/restaurants/${RID}/prefs`, { fulfilment: 'pickup', scheduledFor: null, note: null });
    await page.goto('/checkout');
    const place = page.getByRole('button', { name: /^Placér/ });
    await page.getByRole('radio', { name: /Betal ved afhentning/ }).check();
    await place.click();
    await expect(page.getByText('Bekræft, at du er gammel nok', { exact: false }).first()).toBeVisible();
    await page.getByRole('checkbox', { name: /Jeg er fyldt 16 år/ }).check();
    await expectAccessible(page);
    await place.click();
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/, { timeout: 20_000 });
    const order = (await api<{ orders: PlacedOrder[] }>('GET', `/checkouts/${page.url().split('/').pop()}`)).orders[0]!;

    let { version } = await owner.api<{ version: number }>('GET', `${R}/orders/${order.id}`);
    for (const [path, body] of [
      ['accept', { prepMinutes: 15 }],
      ['status', { to: 'preparing' }],
      ['status', { to: 'ready' }],
    ] as const)
      ({ version } = await owner.api<{ version: number }>('POST', `${R}/orders/${order.id}/${path}`, { ...body, version }));
    await owner.page.goto(`/merchant/${RID}/orders`);
    const ticket = owner.page.locator('article', { hasText: order.orderNumber });
    await ticket.getByRole('button', { name: 'Betaling og udlevering' }).click();
    const check = owner.page.getByRole('dialog', { name: 'Se gyldigt ID (16+)' });
    await check.getByRole('button', { name: 'ID er set, udlevér' }).click();
    await owner.page.getByRole('dialog').getByRole('button', { name: 'Betaling og udlevering' }).click();
    await expect(owner.page.locator('main article', { hasText: order.orderNumber })).toHaveCount(0);
    expect((await owner.api<{ status: string }>('GET', `${R}/orders/${order.id}`)).status).toBe('completed');
  });
});

test('photos go along with a problem report, and only support sees them (F32)', async ({ browser }, info) => {
  const { page, api, context } = who.customer;
  await emptyCart();
  const { order, checkoutId } = await placePickupOrder(context, api);
  await finish(order);
  await page.goto(`/orders/${checkoutId}`);
  await page.getByRole('button', { name: 'Rapportér et problem' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Kvalitet' }).click();
  await dialog.getByLabel('Beskriv problemet').fill('E2E: se billedet.');
  await dialog.locator('input[type=file]').setInputFiles([{ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]);
  await expect(dialog.getByText('Brug et JPEG-, PNG-, WebP- eller HEIC-billede.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Fjern note.txt' }).click();
  await dialog.locator('input[type=file]').setInputFiles(PHOTO);
  await expect(dialog.getByRole('button', { name: 'Send' })).toBeEnabled();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Tak, vi har modtaget din henvendelse')).toBeVisible();

  const support = await browser.newContext({ storageState: AUTH('support'), baseURL: String(info.project.use.baseURL) });
  try {
    const admin = await support.newPage();
    const list = await apiOf(support, String(info.project.use.baseURL))<{ items: { id: string; restaurantOrderId: string; photos: { id: string }[] }[] }>(
      'GET',
      '/admin/complaints?status=open',
    );
    const complaint = list.items.find((c) => c.restaurantOrderId === order.id)!;
    await admin.goto(`/admin/complaints/${complaint.id}`);
    await expect(admin.getByRole('heading', { name: 'Kundens billeder' })).toBeVisible();
    await expect(async () => {
      await admin.reload();
      const img = admin.getByRole('img', { name: 'Billede 1 fra kunden' });
      await expect(img).toBeVisible({ timeout: 8_000 });
      expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    }).toPass({ timeout: 40_000 });
    await expectAccessible(admin);
    // The customer cannot open the file.
    const photo = await context.request.get(`${API_URL}/api/v1/admin/complaints/${complaint.id}/photos/${complaint.photos[0]!.id}`);
    expect([401, 403]).toContain(photo.status());
  } finally {
    await support.close();
  }
});

test('a customer changes name and email (F31)', async ({ browser, request }, info) => {
  const origin = String(info.project.use.baseURL);
  const context = await browser.newContext({ baseURL: origin });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await hideDevOverlay(page);
  const stamp = Date.now();
  const [first, second] = [`e2e-a-${stamp}@demo.test`, `e2e-b-${stamp}@demo.test`];
  const codeFor = async (address: string) => {
    let code = '';
    await expect
      .poll(
        async () => {
          const { messages } = (await (await request.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)).json()) as {
            messages: { ID: string }[];
          };
          if (!messages.length) return '';
          const mail = (await (await request.get(`${MAILPIT}/api/v1/message/${messages[0]!.ID}`)).json()) as { Text: string };
          return (code = mail.Text.match(/\b\d{6}\b/)?.[0] ?? '');
        },
        { timeout: 30_000 },
      )
      .toMatch(/^\d{6}$/);
    return code;
  };
  try {
    const api = apiOf(context, origin);
    await api('POST', '/auth/register', { email: first, password: DEMO.password, firstName: 'Ane', lastName: 'Test' });
    await api('POST', '/auth/verify-email/code', { email: first, code: await codeFor(first) });
    await api('POST', '/auth/login', { email: first, password: DEMO.password }).catch(() => undefined);

    await page.goto('/account/profile');
    await page.getByRole('button', { name: 'Ret navn' }).click();
    await page.getByLabel('Fornavn').fill('');
    await page.getByRole('button', { name: 'Gem' }).click();
    await expect(page.locator('[aria-invalid=true]')).toHaveCount(1);
    await page.getByLabel('Fornavn').fill('Anna');
    await page.getByRole('button', { name: 'Gem' }).click();
    await expect(page.getByText('Dit navn er gemt.')).toBeVisible();
    await expect(page.getByText('Anna Test').first()).toBeVisible();

    await page.getByRole('button', { name: 'Skift email' }).click();
    await page.getByLabel('Ny email').fill(second);
    const form = page.locator('form', { has: page.getByLabel('Ny email') });
    await form.getByLabel('Adgangskode').first().fill('forkert-kode-1');
    await form.getByRole('button', { name: 'Send kode' }).click();
    await expect(page.getByText('Adgangskoden er forkert.')).toBeVisible();
    await form.getByLabel('Adgangskode').first().fill(DEMO.password);
    await form.getByRole('button', { name: 'Send kode' }).click();
    await expect(page.getByText(`Vi har sendt en kode til ${second}`, { exact: false })).toBeVisible();
    await expectAccessible(page);
    await page
      .locator('input[autocomplete=one-time-code]')
      .first()
      .fill(await codeFor(second));
    await expect(page.getByText('Din email er skiftet.')).toBeVisible();
    await expect(page.locator('main').getByText(second).first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test('an owner of several restaurants compares them (F41)', async () => {
  const { page, api } = who.owner;
  const { restaurants } = await api<{ restaurants: { id: string; name: string }[] }>('GET', '/merchant/me');
  await page.goto(`/merchant/${RID}/reports?tab=branches&period=last30`);
  if (restaurants.length < 2) {
    await expect(page.getByRole('tab', { name: 'Alle restauranter' })).toHaveCount(0);
    return;
  }
  await expect(page.getByRole('heading', { name: `${restaurants.length} restauranter` })).toBeVisible();
  for (const r of restaurants) await expect(page.locator('main tbody').getByRole('link', { name: r.name })).toBeVisible();
  await expectAccessible(page);
});
