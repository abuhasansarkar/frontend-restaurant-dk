import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { API_URL, apiOf, AUTH, DEMO, expectAccessible, hideDevOverlay, setDemoAddress, waitForRequestQuota } from './helpers';

/**
 * Who controls which image: restaurants their own (logo, cover, dishes, combos), super admins the
 * platform's (banners, app images, cuisines); customers only see them. Uploads go through the real
 * storage and worker. Everything made here is removed again.
 */

const RID = DEMO.restaurantId;
const R = `/merchant/restaurants/${RID}`;
const PHOTO = join(__dirname, 'fixtures', 'dish.png');

type Image = { thumb: { webp: string } } | null;

const loads = (img: Locator) =>
  expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth), { timeout: 20_000 }).toBeGreaterThan(0);

/** Chooses a file for an image field and waits until it is processed. */
async function upload(page: Page, field: string) {
  await page.locator(`input#${field}`).setInputFiles(PHOTO);
  await expect(page.locator(`div:has(> input#${field})`).getByRole('button', { name: 'Skift billede' })).toBeVisible({ timeout: 40_000 });
}

test.beforeEach(async ({ page, context }) => {
  test.setTimeout(150_000); // may wait a minute for the rate limit
  await waitForRequestQuota(context, 120);
  // Shorter than the test, so its clean-up still runs when something is missing.
  page.setDefaultTimeout(20_000);
  await hideDevOverlay(page);
});

test.describe('super admin', () => {
  test.use({ storageState: AUTH('super') });

  test('a banner with an uploaded image reaches customers, and goes away again', async ({ page, context, browser }, info) => {
    const api = apiOf(context, String(info.project.use.baseURL));
    type Banners = { items: { id: string; titleDa: string; image: Image }[] };
    const mine = async () => (await api<Banners>('GET', '/admin/banners')).items.filter((b) => b.titleDa.startsWith('E2E banner'));
    for (const b of await mine()) await api('DELETE', `/admin/banners/${b.id}`);

    try {
      await page.goto('/admin/catalog');
      await page.getByRole('button', { name: 'Tilføj banner' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: 'Titel (dansk)' }).fill('E2E banner');
      await dialog.getByRole('spinbutton').fill('0');
      // An image is required, and only an upload is offered.
      await dialog.getByRole('button', { name: 'Gem' }).click();
      await expect(dialog.getByText('Upload et billede til banneret.')).toBeVisible();
      await upload(page, 'banner-image');
      await dialog.getByRole('button', { name: 'Gem' }).click();
      await expect(dialog).toBeHidden();
      const card = page.locator('li').filter({ hasText: 'E2E banner' });
      await loads(card.locator('img'));
      await page.reload(); // without the toast
      await loads(card.locator('img'));
      await expectAccessible(page);

      // A visitor sees it, before and after choosing an address.
      const visitor = await browser.newContext();
      const home = await visitor.newPage();
      await home.goto('/');
      const slide = home.locator('section[aria-roledescription]').locator('li', { hasText: 'E2E banner' });
      await expect(slide).toBeVisible();
      await loads(slide.locator('img'));
      await setDemoAddress(home);
      await home.reload();
      await expect(slide).toBeVisible();
      await visitor.close();

      page.once('dialog', (d) => void d.accept());
      await card.getByRole('button', { name: 'Slet' }).click();
      await expect(card).toHaveCount(0);
      expect(await mine()).toHaveLength(0);
    } finally {
      for (const b of await mine()) await api('DELETE', `/admin/banners/${b.id}`);
    }
  });

  test('the home photo and a cuisine image change what customers see', async ({ page, context, browser }, info) => {
    const api = apiOf(context, String(info.project.use.baseURL));
    const slots = (await api<{ items: { slot: string; image: Image }[] }>('GET', '/admin/platform-images')).items;
    const cuisine = (await api<{ items: { code: string; image: Image }[] }>('GET', '/admin/cuisines')).items.find((c) => c.code === 'pizza')!;
    // Never replace an image somebody chose on this machine.
    test.skip(!!slots.find((s) => s.slot === 'home_hero')?.image || !!cuisine.image, 'this database already has a home photo or pizza image');
    try {
      await page.goto('/admin/catalog');
      await upload(page, 'slot-home_hero'); // saved at once
      await expect(page.getByText('Gemt').first()).toBeVisible();

      await page
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: 'pizza', exact: true }) })
        .getByRole('button', { name: 'Redigér' })
        .click();
      await upload(page, 'cuisine-image');
      await page.getByRole('dialog').getByRole('button', { name: 'Gem' }).click();
      await expect(page.getByRole('dialog')).toBeHidden();

      const visitor = await browser.newContext();
      const home = await visitor.newPage();
      await home.goto('/');
      await loads(home.locator('section:has(h1) img'));
      await expectAccessible(home);
      await setDemoAddress(home);
      await home.reload();
      await loads(home.getByRole('button', { name: 'Pizza', exact: true }).locator('img'));
      await visitor.close();
    } finally {
      await api('PUT', '/admin/platform-images/home_hero', { imageMediaId: null });
      await api('PATCH', '/admin/cuisines/pizza', { imageMediaId: null });
    }
  });
});

test.describe('owner', () => {
  test.use({ storageState: AUTH('owner') });

  test('gives a combo its own photo, which customers see, and removes it', async ({ page, context, browser }, info) => {
    const api = apiOf(context, String(info.project.use.baseURL));
    type Combo = { id: string; nameDa: string; image: Image };
    type Menu = { categories: { items: { id: string; isAvailable: boolean; allergensDeclared: boolean }[] }[] };
    const mine = async () => (await api<{ items: Combo[] }>('GET', `${R}/menu/combos`)).items.filter((c) => c.nameDa === 'E2E Fotomenu');
    for (const c of await mine()) await api('DELETE', `${R}/menu/combos/${c.id}`);
    const dish = (await api<Menu>('GET', `${R}/menu`)).categories.flatMap((c) => c.items).find((i) => i.isAvailable && i.allergensDeclared)!;
    const { id } = await api<Combo>('POST', `${R}/menu/combos`, {
      nameDa: 'E2E Fotomenu',
      priceOre: 9900,
      slots: [{ nameDa: 'Ret', choices: [{ itemId: dish.id }] }],
    });
    try {
      await page.goto(`/merchant/${RID}/menu/combos/${id}`);
      await upload(page, 'combo-image');
      const save = page.getByRole('button', { name: 'Gem', exact: true });
      await save.click();
      await expect(save).toBeDisabled();
      await expect.poll(async () => !!(await mine())[0]?.image).toBe(true);

      const visitor = await browser.newContext();
      const shop = await visitor.newPage();
      await shop.goto(`/r/${DEMO.restaurantSlug}`);
      const row = shop.getByRole('button').filter({ hasText: 'E2E Fotomenu' });
      await loads(row.locator('img'));
      await row.click();
      await loads(shop.getByRole('dialog').locator('img'));
      await visitor.close();

      await page.locator('div:has(> input#combo-image)').getByRole('button', { name: 'Fjern' }).click();
      await save.click();
      await expect.poll(async () => (await mine())[0]?.image ?? null).toBeNull();
    } finally {
      await api('DELETE', `${R}/menu/combos/${id}`);
    }
  });

  test('has no way to the platform images', async ({ page, context }, info) => {
    await page.goto('/admin/catalog');
    await expect(page.locator('input[type=file]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tilføj banner' })).toHaveCount(0);
    const api = apiOf(context, String(info.project.use.baseURL));
    await expect(api('GET', '/admin/platform-images')).rejects.toThrow('403');
    await expect(api('POST', '/admin/uploads/presign', { purpose: 'banner', contentType: 'image/png', size: 100 })).rejects.toThrow('403');
  });
});

test.describe('customer', () => {
  test.use({ storageState: AUTH('customer') });

  test('can upload nothing', async ({ context }, info) => {
    const api = apiOf(context, String(info.project.use.baseURL));
    const file = { contentType: 'image/png', size: 100 };
    await expect(api('POST', '/admin/uploads/presign', { purpose: 'banner', ...file })).rejects.toThrow('403');
    await expect(api('POST', `${R}/uploads/presign`, { purpose: 'logo', ...file })).rejects.toThrow('404');
    expect((await context.request.get(`${API_URL}/api/v1/platform-images`)).ok()).toBe(true);
  });
});
