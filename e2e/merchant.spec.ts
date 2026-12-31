import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { apiOf, AUTH, DEMO, expectAccessible, hideDevOverlay, type Call } from './helpers';

/**
 * Merchant back office, as the owner, against the live dev backend: the menu item editor, menu
 * import, timed offers, coupons, delivery zones, the team, special days and pause. Each test creates its own
 * "E2E" records, removes them again, and first clears what an interrupted run left behind.
 */

const RID = DEMO.restaurantId;
const R = `/merchant/restaurants/${RID}`;
const fixture = (name: string) => join(__dirname, 'fixtures', name);

test.use({ storageState: AUTH('owner') });

let api: Call;
test.beforeEach(async ({ context, page }, info) => {
  api = apiOf(context, String(info.project.use.baseURL));
  await hideDevOverlay(page);
});

type MenuItem = {
  id: string;
  nameDa: string;
  sku: string | null;
  basePriceOre: number;
  allergensDeclared: boolean;
  allergens: { code: string; level: string }[];
  dietaryFlags: string[];
  variants: { nameDa: string; priceOre: number; isDefault: boolean }[];
};
type Menu = { categories: { id: string; nameDa: string; items: MenuItem[] }[] };
const items = async () => (await api<Menu>('GET', `${R}/menu`)).categories.flatMap((c) => c.items);

/** The last open dialog (a confirm opens on top of an editor). */
const topDialog = (page: Page) => page.getByRole('dialog').last();

test.describe('menu', () => {
  test('the first option group starts without an empty search result (M09)', async ({ page }) => {
    await page.route(`**/api/v1${R}/menu`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), modifierGroups: [] } });
    });
    await page.goto(`/merchant/${RID}/menu/modifiers`);
    await page.getByRole('button', { name: 'Ny gruppe' }).first().click();
    await expect(page.getByLabel('Navn (dansk)').first()).toBeVisible();
    await expect(page.getByText(/^Ingen grupper matcher/)).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Søg i grupper' }).fill('ost');
    await expect(page.getByText('Ingen grupper matcher “ost”')).toBeVisible();
  });

  test('a dish is created, filled in and deleted (M08)', async ({ page }) => {
    for (const item of (await items()).filter((i) => i.nameDa === 'E2E Testret')) await api('DELETE', `${R}/menu/items/${item.id}`);

    await page.goto(`/merchant/${RID}/menu/items/new`);
    await expect(page.getByText('Varen er en kladde')).toBeVisible();
    await page.getByRole('button', { name: 'Gem', exact: true }).click();
    await expect(page.getByText('Skriv et navn')).toBeVisible();
    await page.locator('#basics input').first().fill('E2E Testret');
    await page.locator('#price input').first().fill('65,50');
    await page.getByRole('button', { name: 'Gem', exact: true }).click();
    await expect(page).toHaveURL(/\/menu\/items\/[0-9a-f-]{36}$/);
    const id = page.url().split('/').pop()!;
    let item = (await items()).find((i) => i.id === id)!;
    expect(item).toMatchObject({ basePriceOre: 6550, allergensDeclared: false });

    // Allergens, a second size and a diet label make it orderable.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: /E2E Testret/ })).toBeVisible();
    await page.getByLabel('Gluten: Indeholder').check();
    await page.getByRole('radio', { name: 'Varianter' }).check();
    await page.locator('#price').getByLabel('Navn (dansk)').nth(1).fill('Stor');
    await page.locator('#price').getByLabel('Pris (kr.)').nth(1).fill('85,00');
    await page.getByRole('button', { name: 'Vegetar' }).click();
    await page.getByRole('button', { name: 'Gem', exact: true }).click();
    await expect(page.getByText('Varen er gemt')).toBeVisible();

    item = (await items()).find((i) => i.id === id)!;
    expect(item.variants.map((v) => [v.nameDa, v.priceOre])).toEqual(
      expect.arrayContaining([
        ['Stor', 8500],
        [expect.any(String), 6550],
      ]),
    );
    expect(item.allergensDeclared).toBe(true);
    expect(item.allergens).toContainEqual(expect.objectContaining({ code: 'gluten', level: 'contains' }));
    expect(item.dietaryFlags).toContain('vegetarian');

    await page.getByRole('button', { name: 'Slet vare' }).click();
    await topDialog(page).getByRole('button', { name: 'Slet vare' }).click();
    await expect(page).toHaveURL(/\/menu$/);
    expect((await items()).some((i) => i.id === id)).toBe(false);
  });

  test('a photo is uploaded to a dish, and one too small is refused (M08, F07)', async ({ page }) => {
    for (const item of (await items()).filter((i) => i.nameDa === 'E2E Fototest')) await api('DELETE', `${R}/menu/items/${item.id}`);

    await page.goto(`/merchant/${RID}/menu/items/new`);
    await page.locator('#basics input').first().fill('E2E Fototest');
    await page.locator('#price input').first().fill('49');
    const file = page.locator('input#item-image');

    // Presign, upload to storage, processing by the worker: too small is refused with the server's reason.
    await file.setInputFiles(fixture('tiny.png'));
    await expect(page.getByText('Billedet er for lille')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('button', { hasText: 'Tilføj billede' })).toBeVisible();

    await file.setInputFiles(fixture('dish.png'));
    await expect(page.getByRole('button', { name: 'Skift billede' })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#basics img')).toHaveAttribute('src', /.+/);
    await page.getByRole('button', { name: 'Gem', exact: true }).click();
    await expect(page).toHaveURL(/\/menu\/items\/[0-9a-f-]{36}$/);
    const id = page.url().split('/').pop()!;
    const saved = (await items()).find((i) => i.id === id) as unknown as { image: { thumb?: string } | null };
    expect(saved.image).toBeTruthy();

    // The processed thumbnail loads from storage.
    await page.reload();
    const img = page.locator('#basics img');
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Slet vare' }).click();
    await topDialog(page).getByRole('button', { name: 'Slet vare' }).click();
    await expect(page).toHaveURL(/\/menu$/);
  });

  test('a CSV import is checked first, then written (M11)', async ({ page }) => {
    const cleanup = async () => {
      for (const item of (await items()).filter((i) => i.sku?.startsWith('E2EIMP'))) await api('DELETE', `${R}/menu/items/${item.id}`);
      for (const c of (await api<Menu>('GET', `${R}/menu`)).categories.filter((c) => c.nameDa === 'E2E Import'))
        await api('DELETE', `${R}/menu/categories/${c.id}`);
    };
    const imported = async () => (await items()).filter((i) => i.sku?.startsWith('E2EIMP'));
    await cleanup();
    try {
      await page.goto(`/merchant/${RID}/menu/import`);
      await expect(page.getByText('Hent CSV-skabelon')).toBeVisible();

      // A file with errors shows them and writes nothing.
      await page.locator('#import-file').setInputFiles(fixture('menu-import-bad.csv'));
      await page.getByRole('button', { name: 'Kør kontrol' }).click();
      await expect(page.getByText('Filen har 1 fejl').first()).toBeVisible();
      expect(await imported()).toHaveLength(0);
      await page.getByRole('button', { name: 'Ret filen og upload igen' }).click();

      // A good file: a dry run first, then the import.
      await page.locator('#import-file').setInputFiles(fixture('menu-import-good.csv'));
      await page.getByRole('button', { name: 'Kør kontrol' }).click();
      await expect(page.getByText('Nye varer')).toBeVisible();
      await expect(page.getByText('1 vare i filen mangler allergener')).toBeVisible();
      expect(await imported()).toHaveLength(0);
      await page.getByRole('button', { name: 'Importér', exact: true }).click();
      await expect(page.getByText('Menuen er importeret').first()).toBeVisible();

      const rows = await imported();
      expect(rows).toHaveLength(2);
      expect(rows.find((i) => i.sku === 'E2EIMP1')).toMatchObject({ nameDa: 'Æblekage med flødeskum', basePriceOre: 4500 });
      expect(rows.filter((i) => !i.allergensDeclared)).toHaveLength(1);
    } finally {
      await cleanup();
    }
  });
});

test.describe('marketing', () => {
  type Coupon = { id: string; code: string; type: string; percent: number | null; maxDiscountOre: number | null; active: boolean; status: string };
  const coupons = async () => (await api<{ items: Coupon[] }>('GET', `${R}/coupons`)).items;

  test('a timed offer is created, shown to customers, paused and deleted (F42)', async ({ page, browser }, info) => {
    type Offer = {
      id: string;
      nameDa: string;
      status: string;
      kind: string;
      percent: number | null;
      lines: { itemId: string; offerPriceOre: number | null }[];
    };
    const offers = async () => (await api<{ items: Offer[] }>('GET', `${R}/offers`)).items;
    for (const o of (await offers()).filter((o) => o.nameDa.startsWith('E2E'))) await api('DELETE', `${R}/offers/${o.id}`);
    const dish = (await items()).find((i) => i.allergensDeclared && !i.variants.length && i.basePriceOre >= 2000)!;

    await page.goto(`/merchant/${RID}/marketing/offers`);
    await page.getByRole('button', { name: 'Nyt tilbud' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Opret tilbud' }).click();
    await expect(dialog).toContainText('Vælg mindst én ret.');
    await dialog.getByRole('textbox', { name: /^Navn, som kunden ser/ }).fill('E2E happy hour');
    await dialog.getByRole('searchbox', { name: 'Søg ret eller kategori' }).fill(dish.nameDa);
    await dialog.getByRole('checkbox', { name: dish.nameDa, exact: true }).click();
    await dialog.getByRole('textbox', { name: /^Rabat i procent/ }).fill('50');
    await dialog.getByRole('button', { name: '7 dage' }).click();
    // The sample a customer will see comes from the server before anything is saved.
    await expect(dialog.getByRole('region', { name: 'Sådan ser kunden det' })).toContainText('50 % rabat · 1 ret');
    await expect(dialog.getByRole('region', { name: 'Sådan ser kunden det' })).toContainText(dish.nameDa);
    await expectAccessible(page);
    await dialog.getByRole('button', { name: 'Opret tilbud' }).click();
    await expect(page.getByText('E2E happy hour er oprettet')).toBeVisible();
    const created = (await offers()).find((o) => o.nameDa === 'E2E happy hour')!;
    const offerPriceOre = Math.floor((dish.basePriceOre + 1) / 2);
    expect(created).toMatchObject({ kind: 'percent', percent: 50, status: 'running', lines: [{ itemId: dish.id, offerPriceOre }] });

    const guest = await browser.newContext({ baseURL: String(info.project.use.baseURL), locale: 'da-DK', serviceWorkers: 'block' });
    try {
      const customer = await guest.newPage();
      await customer.goto(`/r/${DEMO.restaurantSlug}?item=${dish.id}`);
      await expect(customer.getByRole('dialog')).toContainText('E2E happy hour');
      await customer.keyboard.press('Escape');
      const strip = customer.getByRole('region', { name: 'Tilbud lige nu' });
      await expect(strip).toContainText(dish.nameDa);
      await expect(strip).toContainText('Til og med');
      await expectAccessible(customer);
    } finally {
      await guest.close();
    }

    await page.getByRole('button', { name: 'Sæt E2E happy hour på pause' }).click();
    await expect(page.getByText('E2E happy hour er på pause')).toBeVisible();
    expect((await offers()).find((o) => o.id === created.id)?.status).toBe('paused');
    // Its price and dishes are evidence for later before prices: only the rest can still change.
    await page.getByRole('button', { name: 'Redigér E2E happy hour' }).click();
    await expect(dialog.getByRole('textbox', { name: /^Rabat i procent/ })).toBeDisabled();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Slet E2E happy hour' }).click();
    await topDialog(page).getByRole('button', { name: 'Slet tilbud' }).click();
    await expect(page.getByText('E2E happy hour er slettet')).toBeVisible();
    expect((await offers()).some((o) => o.id === created.id)).toBe(false);
  });

  test('a coupon is created, checked, switched off and deleted (M12)', async ({ page }) => {
    for (const c of (await coupons()).filter((c) => c.code.startsWith('E2E'))) await api('DELETE', `${R}/coupons/${c.id}`);
    const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);

    await page.goto(`/merchant/${RID}/marketing/coupons`);
    await page.getByRole('button', { name: 'Ny rabatkode' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Rabatten betales af restauranten');
    await dialog.getByRole('textbox', { name: 'Kode', exact: true }).fill('e2e-sommer');
    await dialog.getByRole('textbox', { name: 'Procent', exact: true }).fill('25');
    await dialog.getByRole('textbox', { name: 'Højst rabat', exact: true }).fill('40');
    await expect(dialog).toContainText('Eksempel: 200,00 kr. mad → rabat 40,00 kr. → 160,00 kr.');
    await dialog.getByRole('textbox', { name: 'Procent', exact: true }).fill('10');
    await dialog.getByRole('textbox', { name: 'Gyldig fra', exact: true }).fill(day(5));
    await dialog.getByRole('textbox', { name: 'Gyldig til', exact: true }).fill(day(2));
    await dialog.getByRole('button', { name: 'Opret rabatkode' }).click();
    await expect(dialog).toContainText('Slutdatoen skal ligge efter startdatoen');
    await dialog.getByRole('textbox', { name: 'Gyldig til', exact: true }).fill(day(30));
    await dialog.getByRole('button', { name: 'Opret rabatkode' }).click();
    await expect(page.getByText('E2E-SOMMER er oprettet')).toBeVisible();

    const created = (await coupons()).find((c) => c.code === 'E2E-SOMMER');
    expect(created).toMatchObject({ type: 'percent', percent: 10, maxDiscountOre: 4000, status: 'scheduled', active: true });

    // A code that already exists is refused.
    await page.getByRole('button', { name: 'Ny rabatkode' }).click();
    await dialog.getByRole('textbox', { name: 'Kode', exact: true }).fill('E2E-SOMMER');
    await dialog.getByRole('textbox', { name: 'Procent', exact: true }).fill('5');
    await dialog.getByRole('button', { name: 'Opret rabatkode' }).click();
    await expect(dialog).toContainText('Koden findes allerede');
    await page.keyboard.press('Escape');

    await page.getByRole('switch', { name: 'E2E-SOMMER slået til' }).click();
    await expect(page.getByText('E2E-SOMMER er slået fra')).toBeVisible();
    expect((await coupons()).find((c) => c.code === 'E2E-SOMMER')?.active).toBe(false);

    await page.getByRole('button', { name: 'Redigér E2E-SOMMER' }).click();
    await page.getByRole('button', { name: 'Slet rabatkode' }).click();
    await topDialog(page).getByRole('button', { name: 'Slet rabatkode' }).click();
    await expect(page.getByText('E2E-SOMMER er slettet')).toBeVisible();
    expect((await coupons()).some((c) => c.code === 'E2E-SOMMER')).toBe(false);
  });
});

test.describe('settings', () => {
  type Zone = { id: string; name: string; kind: string; radiusM: number | null; deliveryFeeOre: number; minOrderOre: number | null; active: boolean };
  const zones = async () => (await api<{ items: Zone[] }>('GET', `${R}/delivery-zones`)).items;

  test('a delivery zone is created, switched off, edited and deleted (M05)', async ({ page }) => {
    for (const z of (await zones()).filter((z) => z.name.startsWith('E2E'))) await api('DELETE', `${R}/delivery-zones/${z.id}`);

    await page.goto(`/merchant/${RID}/settings/delivery-zones`);
    await page.getByRole('button', { name: 'Ny zone' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Navn').fill('E2E Radius');
    await dialog.getByLabel('Radius (km)').fill('4,5');
    await dialog.getByLabel('Leveringsgebyr').fill('39');
    await dialog.getByLabel('Minimumsordre').fill('150');
    await dialog.getByRole('button', { name: 'Opret zone' }).click();
    await expect(page.getByText('Zonen er oprettet')).toBeVisible();
    expect((await zones()).find((z) => z.name === 'E2E Radius')).toMatchObject({
      kind: 'radius',
      radiusM: 4500,
      deliveryFeeOre: 3900,
      minOrderOre: 15000,
      active: true,
    });

    await page.getByRole('switch', { name: 'E2E Radius slået til' }).click();
    await expect(page.getByText('E2E Radius er slået fra')).toBeVisible();

    await page.getByRole('button', { name: 'Redigér E2E Radius' }).click();
    await expect(dialog).toContainText('Typen kan ikke ændres');
    await dialog.getByLabel('Leveringsgebyr').fill('45,00');
    await dialog.getByRole('button', { name: 'Gem zone' }).click();
    await expect(page.getByText('Zonen er gemt')).toBeVisible();
    expect((await zones()).find((z) => z.name === 'E2E Radius')).toMatchObject({ deliveryFeeOre: 4500, active: false });

    await page.getByRole('button', { name: 'Redigér E2E Radius' }).click();
    await dialog.getByRole('button', { name: 'Slet zone' }).click();
    await topDialog(page).getByRole('button', { name: 'Slet zone' }).click();
    await expect(page.getByText('Zonen er slettet')).toBeVisible();
    expect((await zones()).some((z) => z.name === 'E2E Radius')).toBe(false);
  });

  test('a polygon zone is checked, created, moved to the top and found by an address test (M05)', async ({ page }) => {
    type Placed = Zone & { priority: number; vertices: number | null };
    const all = async () => (await api<{ items: Placed[] }>('GET', `${R}/delivery-zones`)).items;
    for (const z of (await all()).filter((z) => z.name.startsWith('E2E'))) await api('DELETE', `${R}/delivery-zones/${z.id}`);
    const original = await all();
    try {
      await page.goto(`/merchant/${RID}/settings/delivery-zones`);
      await expect(page.getByText('Zoner i prioriteret rækkefølge')).toBeVisible({ timeout: 20_000 });
      const dialog = page.getByRole('dialog');

      await page.getByRole('button', { name: 'Ny zone' }).click();
      await dialog.getByText('Område af punkter').click();
      await dialog.getByLabel('Navn').fill('E2E Område');
      // The form checks each line and the fee range before anything is sent.
      await dialog.getByLabel('Hjørnepunkter').fill('55.66, 12.55\nhello');
      await dialog.getByLabel('Leveringsgebyr').fill('300');
      await dialog.getByRole('button', { name: 'Opret zone' }).click();
      await expect(dialog.getByText('Linje 2 er ikke et punkt')).toBeVisible();
      await expect(dialog.getByText('Gebyret skal være 0–200 kr.')).toBeVisible();
      await dialog.getByLabel('Hjørnepunkter').fill('55.665, 12.550\n55.665, 12.580\n55.682, 12.580\n55.682, 12.550');
      await dialog.getByLabel('Leveringsgebyr').fill('19,50');
      await dialog.getByRole('button', { name: 'Opret zone' }).click();
      await expect(page.getByText('Zonen er oprettet')).toBeVisible();
      await expect.poll(async () => (await all()).find((z) => z.name === 'E2E Område')).toMatchObject({ kind: 'polygon', deliveryFeeOre: 1950 });

      // A shape that crosses itself is refused by the server.
      await page.getByRole('button', { name: 'Ny zone' }).click();
      await dialog.getByText('Område af punkter').click();
      await dialog.getByLabel('Navn').fill('E2E Sløjfe');
      await dialog.getByLabel('Hjørnepunkter').fill('55.665, 12.550\n55.682, 12.580\n55.665, 12.580\n55.682, 12.550');
      await dialog.getByRole('button', { name: 'Opret zone' }).click();
      await expect(dialog.getByText(/ikke en gyldig form/)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();

      // To the top of the list, one step at a time.
      const up = page.getByRole('button', { name: 'Flyt E2E Område op' });
      while (await up.isEnabled()) {
        await up.click();
        await expect(page.getByText('Rækkefølgen er gemt').first()).toBeVisible();
        await expect.poll(async () => (await all()).find((z) => z.name === 'E2E Område')?.priority).toBeLessThan(99);
        if ((await all())[0]?.name === 'E2E Område') break;
      }
      await expect.poll(async () => (await all())[0]?.name).toBe('E2E Område');
      await expect(page.getByRole('main').locator('ol li').first()).toContainText('E2E Område');

      // The restaurant's own street is inside the new zone and the inner radius zone.
      await page.getByRole('combobox', { name: 'Adresse' }).fill('Vesterbrogade 10');
      await page.getByRole('option', { name: /^Vesterbrogade 10,/ }).click();
      await expect(page.getByText('E2E Område leverer hertil')).toBeVisible();
      await expect(page.getByText(/Overlapper Indre by/)).toBeVisible();
    } finally {
      for (const z of (await all()).filter((z) => z.name.startsWith('E2E'))) await api('DELETE', `${R}/delivery-zones/${z.id}`);
      for (const z of original) await api('PATCH', `${R}/delivery-zones/${z.id}`, { priority: z.priority }).catch(() => undefined);
    }
  });

  test('pickup and delivery are switched, and the last service stays on (M06)', async ({ page }) => {
    type Services = { deliveryEnabled: boolean; pickupEnabled: boolean };
    const original = await api<Services>('GET', R);
    const services = page.getByRole('main');
    // Each switch is named by its service and its summary, e.g. "Levering 2 aktive zoner · …".
    const toggle = (name: string) => services.getByRole('switch', { name: new RegExp(`^${name} `) });
    try {
      await page.goto(`/merchant/${RID}/settings/pickup`);
      await expect(page.getByText('Betaling ved afhentning')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('main').getByRole('navigation').getByRole('link', { name: 'Levering & afhentning' })).toHaveAttribute('aria-current', 'page');

      // Pickup off: delivery is now the only service and can't be switched off.
      await toggle('Afhentning').click();
      await expect(page.getByText('Afhentning er slået fra')).toBeVisible();
      await expect.poll(async () => (await api<Services>('GET', R)).pickupEnabled).toBe(false);
      await expect(toggle('Levering')).toBeDisabled();
      await expect(page.getByText('Mindst én tjeneste skal være slået til')).toBeVisible();

      // Pickup on again, then delivery off after a confirmation.
      await toggle('Afhentning').click();
      await expect.poll(async () => (await api<Services>('GET', R)).pickupEnabled).toBe(true);
      await expect(toggle('Levering')).toBeEnabled();
      await toggle('Levering').click();
      await expect(page.getByRole('dialog')).toContainText('Aktive ordrer påvirkes ikke');
      await page.getByRole('dialog').getByRole('button', { name: 'Slå levering fra' }).click();
      await expect.poll(async () => (await api<Services>('GET', R)).deliveryEnabled).toBe(false);
      await expect(toggle('Afhentning')).toBeDisabled();
      await toggle('Levering').click();
      await expect.poll(async () => (await api<Services>('GET', R)).deliveryEnabled).toBe(true);
    } finally {
      await api('PATCH', R, { deliveryEnabled: true, pickupEnabled: true }).catch(() => undefined);
      await api('PATCH', R, original).catch(() => undefined);
    }
  });

  test('a special day is added and removed, and orders are paused and resumed (M04)', async ({ page }) => {
    type Special = { id: string; date: string; closed: boolean; note: string | null };
    const specials = async () => (await api<{ items: Special[] }>('GET', `${R}/special-hours`)).items.filter((d) => d.note === 'E2E');
    for (const d of await specials()) await api('DELETE', `${R}/special-hours/${d.id}`);
    const future = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);

    try {
      await page.goto(`/merchant/${RID}/settings/hours`);
      await page.getByRole('button', { name: 'Tilføj særlig dag' }).click();
      await page.locator('input[type=date]').fill(future);
      await page.getByLabel('Note').fill('E2E');
      await page.getByRole('button', { name: 'Tilføj', exact: true }).click();
      await expect(page.getByText(/er tilføjet/)).toBeVisible();
      expect(await specials()).toEqual([expect.objectContaining({ date: future, closed: true })]);
      await page.getByRole('button', { name: /^Fjern særlig dag/ }).click();
      await expect.poll(async () => (await specials()).length).toBe(0);

      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: '15 min' }).click();
      await expect(page.getByText('Nye ordrer er sat på pause')).toBeVisible();
      await page.getByRole('button', { name: 'Genoptag' }).click();
      await expect(page.getByText('I tager imod ordrer igen')).toBeVisible();
      expect((await api<{ pausedUntil: string | null }>('GET', R)).pausedUntil).toBeFalsy();
    } finally {
      // Never leave the demo restaurant paused for the other suites.
      if ((await api<{ pausedUntil: string | null }>('GET', R)).pausedUntil) await api('POST', `${R}/resume`, {});
      for (const d of await specials()) await api('DELETE', `${R}/special-hours/${d.id}`);
    }
  });
});

test.describe('team', () => {
  type Staff = {
    members: { membershipId: string; firstName: string | null; lastName: string | null; email: string | null; rolesHere: string[]; status: string }[];
    invites: { id: string; email: string | null }[];
  };
  const staff = () => api<Staff>('GET', `${R}/staff`);
  const INVITEE = 'e2e-invitee@demo.test';

  test('an invite is sent and withdrawn, and a member is deactivated and reactivated (M13)', async ({ page }) => {
    for (const i of (await staff()).invites.filter((i) => i.email === INVITEE)) await api('DELETE', `/merchant/staff/invites/${i.id}`);
    const kitchen = (await staff()).members.find((m) => m.rolesHere.includes('kitchen') && !m.rolesHere.includes('manager'))!;
    if (kitchen.status !== 'active') await api('POST', `/merchant/staff/${kitchen.membershipId}/reactivate`, {});
    const name = [kitchen.firstName, kitchen.lastName].filter(Boolean).join(' ') || kitchen.email!;

    try {
      await page.goto(`/merchant/${RID}/staff`);
      await page.getByRole('button', { name: 'Invitér' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Send invitation' }).click();
      await expect(dialog).toContainText('Skriv en email eller et mobilnummer');
      await dialog.getByLabel('Email').fill(INVITEE);
      await dialog.getByLabel('Fornavn').fill('Eva');
      await dialog.getByRole('button', { name: 'Send invitation' }).click();
      await expect(page.getByText(`Invitation sendt til ${INVITEE}`)).toBeVisible();
      // The message leaves the button free, so the next person can be invited straight away.
      await page.getByRole('button', { name: 'Invitér' }).click();
      await dialog.getByRole('button', { name: 'Send invitation' }).click({ trial: true, timeout: 2_500 });
      await expect(page.getByText(`Invitation sendt til ${INVITEE}`)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      expect((await staff()).invites.some((i) => i.email === INVITEE)).toBe(true);

      await page.getByRole('tab', { name: /^Invitationer/ }).click();
      const pending = page.getByRole('list', { name: 'Ventende invitationer' }).getByRole('listitem').filter({ hasText: INVITEE });
      await pending.getByRole('button', { name: 'Træk tilbage' }).click();
      await expect(page.getByText('Invitationen er trukket tilbage')).toBeVisible();
      expect((await staff()).invites.some((i) => i.email === INVITEE)).toBe(false);

      await page.getByRole('tab', { name: /^Medlemmer/ }).click();
      await page.getByRole('button', { name: `Deaktivér ${name}` }).click();
      await expect(page.getByRole('dialog')).toContainText('Logges ud på alle enheder');
      await page.getByRole('dialog').getByRole('button', { name: 'Deaktivér' }).click();
      await expect(page.getByText(`${name} er deaktiveret`)).toBeVisible();
      await page.getByRole('button', { name: `Genaktivér ${name}` }).click();
      await expect(page.getByText(`${name} er genaktiveret`)).toBeVisible();
      expect((await staff()).members.find((m) => m.membershipId === kitchen.membershipId)?.status).toBe('active');
    } finally {
      for (const i of (await staff()).invites.filter((i) => i.email === INVITEE)) await api('DELETE', `/merchant/staff/invites/${i.id}`);
      if ((await staff()).members.find((m) => m.membershipId === kitchen.membershipId)?.status !== 'active')
        await api('POST', `/merchant/staff/${kitchen.membershipId}/reactivate`, {});
    }
  });
});

test.describe('devices and alerts', () => {
  test('a kitchen screen is renamed (M14)', async ({ page }) => {
    type Devices = { devices: { id: string; name: string }[] };
    for (const d of (await api<Devices>('GET', `${R}/staff`)).devices) if (d.name.startsWith('E2E')) await api('DELETE', `${R}/devices/${d.id}`);
    const created = await api<{ device: { id: string } }>('POST', `${R}/devices`, { name: 'E2E skærm' });
    try {
      await page.goto(`/merchant/${RID}/settings/devices`);
      await page.getByRole('button', { name: 'Omdøb E2E skærm' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Navn').fill('E2E grill');
      await dialog.getByRole('button', { name: 'Gem' }).click();
      await expect(page.getByText('Skærmen hedder nu E2E grill')).toBeVisible();
      const devices = (await api<Devices>('GET', `${R}/staff`)).devices;
      expect(devices.find((d) => d.id === created.device.id)?.name).toBe('E2E grill');
    } finally {
      await api('DELETE', `${R}/devices/${created.device.id}`);
    }
  });

  test('account alerts are saved on the server (M20)', async ({ page }) => {
    type Prefs = { escalationSms: boolean; newOrderPush: boolean };
    const before = await api<Prefs>('GET', '/me/notification-preferences');
    try {
      await page.goto(`/merchant/${RID}/settings/notifications`);
      const push = page.getByRole('switch', { name: 'Push ved nye ordrer' });
      await expect(push).toHaveAttribute('aria-checked', String(before.newOrderPush));
      await push.click();
      await expect(push).toHaveAttribute('aria-checked', String(!before.newOrderPush));
      await expect.poll(async () => (await api<Prefs>('GET', '/me/notification-preferences')).newOrderPush).toBe(!before.newOrderPush);
    } finally {
      await api('PUT', '/me/notification-preferences', before);
    }
  });
});

test.describe('shell and payments', () => {
  test("the payment provider's return link opens the payment account page (M18)", async ({ page }) => {
    const account = await api<{ provider: string | null; platformEnabled: boolean }>('GET', `${R}/payment-account`);
    await page.goto(`/merchant/restaurants/${RID}/payments?onboarding=return`);
    await expect(page).toHaveURL(`/merchant/${RID}/payments/account?onboarding=return`);
    if (account.platformEnabled && account.provider) {
      await expect(page.getByRole('heading', { name: 'Jeres betalingskonto' })).toBeVisible();
      await expect(page.getByText('Velkommen tilbage')).toBeVisible();
    } else {
      // No payment provider configured (the dev default): the page says so and no tab leads here.
      await expect(page.getByText('Onlinebetaling er ikke slået til endnu')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Onlinebetaling' })).toHaveCount(0);
    }
  });

  test('the bell opens the in-app messages', async ({ page }) => {
    await page.goto(`/merchant/${RID}`);
    await page.getByRole('button', { name: /^Notifikationer/ }).click();
    const panel = page.getByRole('dialog', { name: 'Notifikationer' });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('listitem').first().or(panel.getByText('Ingen notifikationer'))).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  });

  test('an unknown back-office page is a 404 inside the shell', async ({ page }) => {
    await page.goto(`/merchant/${RID}/no-such-page`);
    await expect(page.getByRole('heading', { name: 'Siden findes ikke' })).toBeVisible();
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await page.getByRole('link', { name: 'Til oversigten' }).click();
    await expect(page).toHaveURL(new RegExp(`/merchant/${RID}$`));
  });
});
