import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { apiOf, AUTH, DEMO, hideDevOverlay, type Call } from './helpers';

/**
 * Merchant back office, as the owner, against the live dev backend: the menu item editor, menu
 * import, coupons, delivery zones, the team, special days and pause. Each test creates its own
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
