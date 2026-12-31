import { expect, test } from '@playwright/test';
import { DEMO, expectAccessible, setDemoAddress } from './helpers';

const PAGES = [
  '/',
  '/en',
  '/restaurants',
  '/kobenhavn',
  '/kobenhavn/pizza',
  '/help',
  '/terms',
  '/privacy',
  '/cookies',
  '/allergens-info',
  '/search?q=pizza',
  '/cart',
  '/login',
  '/register',
  '/reset',
  '/merchant/login',
  '/merchant/register',
  '/admin/login',
  '/admin-invite?token=e2e-not-a-real-token',
  '/delivery/login',
];

test.describe('public pages are accessible', () => {
  for (const path of PAGES) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expectAccessible(page);
    });
  }

  test('unknown page shows the 404', async ({ page }) => {
    const res = await page.goto('/no-such-page-x');
    expect(res?.status()).toBe(404);
    await expectAccessible(page);
  });
});

test('the server and the browser draw the same page', async ({ page }) => {
  // React reports a difference as a page error and draws everything again.
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`${new URL(page.url()).pathname}: ${error.message}`));
  await setDemoAddress(page);
  for (const path of ['/', '/restaurants', `/r/${DEMO.restaurantSlug}`, '/cart', '/checkout', '/en/cart', '/login']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  expect(errors).toEqual([]);
});

test('a new cart follows the pickup chosen in the header, and keeps the customer’s own choice after that', async ({ page }) => {
  const add = async () => {
    await page.locator('section[id^="cat-"] button[aria-haspopup=dialog]', { hasText: 'Margherita' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Hvidløg').click();
    await dialog.getByRole('button', { name: /^Læg i kurv/ }).click();
    await expect(dialog).toBeHidden();
  };
  const inCart = (name: string) => page.getByRole('main').getByRole('radio', { name, exact: true });

  await page.goto(`/r/${DEMO.restaurantSlug}`);
  await page.getByRole('banner').getByRole('radio', { name: 'Afhentning' }).filter({ visible: true }).first().click();
  await add();
  await page.goto('/cart');
  await expect(inCart('Afhentning')).toBeChecked();

  await inCart('Levering').click();
  await expect(inCart('Levering')).toBeChecked();
  await page.goto(`/r/${DEMO.restaurantSlug}`);
  await add();
  await page.goto('/cart');
  await expect(inCart('Levering')).toBeChecked();
});

test.describe('restaurant page (C04)', () => {
  test('shows the menu and is accessible with an address', async ({ page }) => {
    await setDemoAddress(page);
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Demo Pizzeria' })).toBeVisible();
    await expect(page.getByText('Margherita').first()).toBeVisible();
    await expectAccessible(page);
  });

  test('guest adds an item with a required choice to the cart', async ({ page, request }) => {
    const r = await (await request.get(`${process.env.E2E_API_URL ?? 'http://localhost:4000'}/api/v1/restaurants/${DEMO.restaurantSlug}`)).json();
    test.skip(!r.status?.delivery?.acceptingOrders, 'the demo restaurant is closed right now');
    await setDemoAddress(page);
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    await page.locator('section[id^="cat-"] button[aria-haspopup=dialog]', { hasText: 'Margherita' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /^Læg i kurv/ }).click();
    await expect(dialog.locator('fieldset[aria-invalid=true]')).toBeVisible();
    await dialog.getByText('Hvidløg').click();
    await dialog.getByRole('button', { name: /^Læg i kurv/ }).click();
    await expect(dialog).toBeHidden();
    // The header cart opens the cart sheet; from there the full cart page.
    await page
      .getByRole('banner')
      .getByRole('button', { name: /^Kurv: \d+ var/ })
      .click();
    const sheet = page.getByRole('dialog', { name: /^Kurv/ });
    await expect(sheet.getByText('Margherita').first()).toBeVisible();
    await sheet.getByRole('link', { name: 'Se hele kurven' }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(sheet).toBeHidden();
    await expect(page.getByText('Margherita').first()).toBeVisible();
    await expect(page.getByText('I alt')).toBeVisible();
  });

  test('quick "+" adds a plain dish without opening it', async ({ page, request }) => {
    const r = await (await request.get(`${process.env.E2E_API_URL ?? 'http://localhost:4000'}/api/v1/restaurants/${DEMO.restaurantSlug}`)).json();
    test.skip(!r.status?.delivery?.acceptingOrders, 'the demo restaurant is closed right now');
    await setDemoAddress(page);
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Drikke' })).toBeVisible();
    await page.getByRole('button', { name: 'Læg Danskvand 0,5 l i kurven' }).first().click();
    await expect(page.getByText('Danskvand 0,5 l er lagt i kurven')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('banner').getByRole('button', { name: /^Kurv: \d+ var/ })).toBeVisible();
    // A dish with a required choice opens instead.
    await page.getByRole('button', { name: 'Læg Margherita i kurven' }).first().click();
    await expect(page.getByRole('dialog', { name: 'Margherita' })).toBeVisible();
  });

  test('guest orders a combo with a paid upgrade (F28)', async ({ page, request }) => {
    const r = await (await request.get(`${process.env.E2E_API_URL ?? 'http://localhost:4000'}/api/v1/restaurants/${DEMO.restaurantSlug}`)).json();
    test.skip(!r.status?.delivery?.acceptingOrders, 'the demo restaurant is closed right now');
    await setDemoAddress(page);
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Menuer', exact: true })).toBeVisible();
    await page.locator('button[aria-haspopup=dialog]', { hasText: 'Pizzamenu' }).click();
    const dialog = page.getByRole('dialog', { name: 'Pizzamenu' });
    await expect(dialog.getByRole('button', { name: 'Læg i kurv · 119,00 kr.' })).toBeVisible();

    // Both steps are required.
    await dialog.getByRole('button', { name: /^Læg i kurv/ }).click();
    await expect(dialog.locator('fieldset[aria-invalid=true]')).toHaveCount(2);

    await dialog.getByRole('radio', { name: /Pepperoni/ }).check();
    await dialog.getByRole('radio', { name: /Danskvand/ }).check();
    await expect(dialog.locator('fieldset[aria-invalid=true]')).toHaveCount(0);
    await expectAccessible(page);
    await dialog.getByRole('button', { name: 'Læg i kurv · 129,00 kr.' }).click();
    await expect(dialog).toBeHidden();

    await page.goto('/cart');
    await expect(page.getByText('Pizzamenu').first()).toBeVisible();
    await expect(page.getByText('Pepperoni (Stor), Danskvand 0,5 l').first()).toBeVisible();
    await expect(page.getByText('129,00 kr.').first()).toBeVisible();
  });
});

test.describe('pickup map (C02)', () => {
  test('shows pickup restaurants on a map that selects the list row', async ({ page }) => {
    await setDemoAddress(page);
    await page.addInitScript(() => {
      const saved = JSON.parse(localStorage.getItem('rdk.location.v1') ?? '{}');
      localStorage.setItem('rdk.location.v1', JSON.stringify({ ...saved, mode: 'pickup' }));
    });
    await page.goto('/restaurants');
    await page.getByRole('button', { name: 'Kort', exact: true }).click();
    const map = page.getByRole('region', { name: 'Kort over restauranter til afhentning' });
    await expect(map).toBeVisible();
    const pin = map.getByRole('button', { name: /^Demo Pizzeria, .* km væk$/ });
    await expect(pin).toBeVisible();
    await pin.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(map.getByRole('button', { name: 'Zoom ind' })).toHaveCount(0); // zoom buttons sit outside the region
    await page.getByRole('button', { name: 'Zoom ind' }).click();
    await expect(page.getByRole('link', { name: /Demo Pizzeria/ }).first()).toBeVisible();
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Liste', exact: true }).click();
    await expect(map).toHaveCount(0);
  });
});

test.describe('pickup nearby page', () => {
  test('switches to pickup and shows cards next to the map', async ({ page }) => {
    await setDemoAddress(page);
    await page.goto('/pickup');
    await expect(page.getByRole('heading', { level: 1, name: 'Afhentning i nærheden' })).toBeVisible();
    await expect(
      page
        .getByRole('radio', { name: 'Afhentning' })
        .or(page.getByRole('button', { name: 'Afhentning', pressed: true }))
        .first(),
    ).toBeVisible();
    const map = page.getByRole('region', { name: 'Kort over restauranter til afhentning' }).last();
    await expect(map).toBeVisible();
    const pin = map.getByRole('button', { name: /^Demo Pizzeria, .* km væk$/ });
    await pin.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('link', { name: /Demo Pizzeria/ }).first()).toBeVisible();
    await expectAccessible(page);
  });
});

test.describe('pickup map search area', () => {
  test('panning the map offers "Søg i dette område" and lists around the centre', async ({ page }) => {
    await setDemoAddress(page);
    await page.goto('/pickup');
    const map = page.getByRole('region', { name: 'Kort over restauranter til afhentning' }).last();
    await expect(map.getByRole('button', { name: /^Demo Pizzeria, .* km væk$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Søg i dette område' })).toHaveCount(0);
    await map.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await page.getByRole('button', { name: 'Søg i dette område' }).click();
    await expect(page.getByText('omkring kortets midte')).toBeVisible();
    await page.getByRole('button', { name: 'Tilbage til min adresse' }).click();
    await expect(page.getByText('omkring kortets midte')).toHaveCount(0);
  });
});

test.describe('search start and recently viewed (C06)', () => {
  test('popular searches run a search; a visited restaurant shows under "Senest set"', async ({ page }) => {
    await setDemoAddress(page);
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Demo Pizzeria' })).toBeVisible();
    await page.goto('/search');
    await expect(page.getByRole('heading', { name: 'Populære søgninger' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Udforsk køkkener' })).toBeVisible();
    const recent = page.getByRole('region', { name: 'Senest set' });
    await expect(recent.getByRole('link', { name: 'Demo Pizzeria' })).toBeVisible();
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Pizza', exact: true }).first().click();
    await expect(page).toHaveURL(/q=Pizza/);
    await expect(page.getByRole('heading', { name: 'Restauranter' })).toBeVisible();
  });
});

test.describe('SEO and install metadata', () => {
  test('sitemap lists cities and restaurants with alternates', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    expect(xml).toContain('/kobenhavn</loc>');
    expect(xml).toContain(`/r/${DEMO.restaurantSlug}</loc>`);
    expect(xml).toMatch(/hreflang="en" href="[^"]+\/en\/restaurants"/);
  });

  test('robots blocks crawlers outside production', async ({ request }) => {
    const txt = await (await request.get('/robots.txt')).text();
    if (process.env.NEXT_PUBLIC_APP_ENV === 'production') expect(txt).toContain('Disallow: /merchant');
    else expect(txt).toContain('Disallow: /');
  });

  test('manifest and icons', async ({ request }) => {
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    expect(manifest).toMatchObject({ display: 'standalone', orientation: 'portrait' });
    for (const icon of manifest.icons as { src: string }[]) {
      const res = await request.get(icon.src);
      expect(res.headers()['content-type']).toBe('image/png');
    }
  });

  test('restaurant page has canonical, hreflang and JSON-LD', async ({ page }) => {
    await page.goto(`/r/${DEMO.restaurantSlug}`);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(`/r/${DEMO.restaurantSlug}$`));
    await expect(page.locator('link[rel=alternate][hreflang=en]')).toHaveAttribute('href', new RegExp(`/en/r/${DEMO.restaurantSlug}$`));
    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent())!);
    expect(ld).toMatchObject({ '@type': 'Restaurant', name: 'Demo Pizzeria' });
  });

  test('an admin invitation link without a valid token says so (SA02)', async ({ page }) => {
    await page.goto('/admin-invite');
    await expect(page.getByRole('heading', { name: 'Bliv administrator' })).toBeVisible();
    await expect(page.getByText('Linket er ugyldigt eller udløbet. Bed en super-administrator')).toBeVisible();
    await page.goto('/admin-invite?token=e2e-not-a-real-token');
    await expect(page.getByText('Linket er ugyldigt eller udløbet.')).toBeVisible();
  });
});
