import { expect, test } from '@playwright/test';
import { DEMO, expectAccessible } from './helpers';

/** A guest looks around with only a postcode, and gives the address when it is time to order. */
test('a postcode shows the area’s restaurants; an order asks for the full address', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('main').getByRole('combobox', { name: 'Adresse' }).first();
  await search.fill('1620');
  const area = page.getByRole('option', { name: /^1620 København V/ });
  await expect(area).toBeVisible();
  await expect(page.getByRole('option').first()).toHaveText(/^1620 København VHele området$/);
  await expectAccessible(page);
  await search.press('Enter');
  await expect(page.getByRole('heading', { name: 'Levering til 1620 København V' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skift adresse: 1620 København V' }).first()).toBeVisible();
  await expect(page.locator(`a[href="/r/${DEMO.restaurantSlug}"]`).first()).toBeVisible();

  await page.goto(`/r/${DEMO.restaurantSlug}`);
  await page.locator('section[id^="cat-"] button[aria-haspopup=dialog]', { hasText: 'Margherita' }).click();
  await page.getByRole('dialog').getByText('Hvidløg').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Læg i kurv/ })
    .click();
  await expect(page.getByRole('dialog')).toBeHidden();

  // The cart needs a house: here a postcode offers addresses only.
  await page.goto('/cart');
  const main = page.getByRole('main');
  await expect(main.getByText('Vælg en leveringsadresse.').first()).toBeVisible();
  await main.getByRole('button', { name: 'Vælg adresse' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Skriv vej og husnummer, så maden kan blive leveret.')).toBeVisible();
  await dialog.getByRole('combobox').fill('1620');
  await expect(dialog.getByRole('option', { name: /^Vesterbrogade/ }).first()).toBeVisible();
  await expect(dialog.getByRole('option', { name: /Hele området/ })).toHaveCount(0);
  await dialog.getByRole('combobox').fill('Vesterbrogade 10');
  await dialog.getByRole('option', { name: /^Vesterbrogade 10,/ }).click();
  await expect(main.getByText('Vesterbrogade 10, 1620 København V')).toBeVisible();
  await expect(main.getByText('Vælg en leveringsadresse.')).toHaveCount(0);

  // Back to looking around: the address is forgotten, so no order goes there by mistake.
  await page
    .getByRole('button', { name: /^Skift adresse: Vesterbrogade 10/ })
    .first()
    .click();
  await page.getByRole('dialog').getByRole('combobox').fill('2200 køb');
  await page.getByRole('option', { name: /^2200 København N/ }).click();
  await expect(main.getByText('Vælg en leveringsadresse.').first()).toBeVisible();
  await expect(main.getByText('Vesterbrogade 10, 1620 København V')).toHaveCount(0);
  await page.reload();
  await expect(main.getByText('Vælg en leveringsadresse.').first()).toBeVisible();
});
