import { expect, test, type Page } from '@playwright/test';
import { apiOf, AUTH, DEMO, hideDevOverlay, type Call } from './helpers';

/**
 * Money screens of the back office, as the owner, against the live dev backend: matching card-terminal
 * transactions (P06), recording a refund and the refunds list (P07), the printed tickets (P05) and the
 * monthly statements. A match made here is removed again; the refund (10 kr.) stays, as refunds do.
 */

const RID = DEMO.restaurantId;
const R = `/merchant/restaurants/${RID}`;
/** "19,80 kr." as the app writes it (no-break spaces normalised by Playwright's text matching). */
const kr = (ore: number) => `${new Intl.NumberFormat('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ore / 100)} kr.`;

type Tx = {
  id: string;
  status: string;
  amountOre: number;
  autoMatch: boolean;
  match: { type: string; orderNumber: string } | null;
  suggestions?: { orderNumber: string }[];
};
type OrderRow = {
  id: string;
  orderNumber: string;
  totalOre: number;
  payment: { collectionMethod?: string; amountPaidOre: number; amountRefundedOre: number } | null;
};

test.use({ storageState: AUTH('owner') });

let api: Call;
test.beforeEach(async ({ context, page }, info) => {
  api = apiOf(context, String(info.project.use.baseURL));
  await hideDevOverlay(page);
});

const topDialog = (page: Page) => page.getByRole('dialog').last();

test('payments has its tabs, with the overview first (M17)', async ({ page }) => {
  await page.goto(`/merchant/${RID}/payments`);
  await expect(page.getByText('Betalt i alt')).toBeVisible({ timeout: 25_000 });
  const tabs = page.getByRole('main').getByRole('navigation');
  for (const label of ['Oversigt', 'Opgørelser', 'Terminal', 'Refusioner']) await expect(tabs.getByRole('link', { name: label, exact: true })).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'Oversigt', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('a terminal transaction is matched by hand, then unmatched (P06)', async ({ page }) => {
  // Something to match: undo a manual match an earlier run left.
  const unmatched = async () => (await api<{ items: Tx[] }>('GET', `${R}/terminal-transactions?matched=false`)).items.filter((x) => x.status === 'approved');
  let open = await unmatched();
  if (!open.length) {
    const manual = (await api<{ items: Tx[] }>('GET', `${R}/terminal-transactions?matched=true`)).items.find((x) => x.match?.type === 'manual');
    if (manual) await api('POST', `${R}/terminal-transactions/${manual.id}/unmatch`);
    open = await unmatched();
  }
  expect(open.length, 'the dev seed has approved terminal transactions').toBeGreaterThan(0);
  const tx = open[0]!;

  await page.goto(`/merchant/${RID}/payments/terminal`);
  await expect(page.getByText('Korttransaktioner fra jeres terminal')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('tab', { name: /Umatchede \(\d+\+?\)/ })).toBeVisible();
  await expect(page.getByText(kr(tx.amountOre)).first()).toBeVisible();

  await page.getByRole('button', { name: 'Find ordre' }).first().click();
  const sheet = topDialog(page);
  await expect(sheet.getByText('Match transaktion')).toBeVisible();
  let number: string;
  const suggestion = tx.suggestions?.[0];
  if (suggestion) {
    number = suggestion.orderNumber;
    await sheet.getByRole('radio').first().check();
  } else {
    // The seed's order paid on the terminal: find it by its number.
    const orders = (await api<{ items: OrderRow[] }>('GET', `${R}/orders?status=completed`)).items;
    number = orders.find((x) => x.payment?.collectionMethod === 'terminal')!.orderNumber;
    await sheet.getByRole('textbox').fill(number);
  }
  await sheet.getByRole('button', { name: 'Match', exact: true }).click();
  await expect(page.getByText(`Matchet til ${number}`)).toBeVisible();
  const after = (await api<{ items: Tx[] }>('GET', `${R}/terminal-transactions?matched=true`)).items.find((x) => x.id === tx.id);
  expect(after?.match).toMatchObject({ type: 'manual', orderNumber: number });

  await page.getByRole('tab', { name: 'Matchede', exact: true }).click();
  const row = page.getByRole('listitem').filter({ hasText: number }).filter({ hasText: 'manuelt' });
  await row.getByRole('button', { name: /Fjern match/ }).click();
  await expect(topDialog(page).getByText(`Fjern match til ${number}?`)).toBeVisible();
  await topDialog(page).getByRole('button', { name: 'Fjern match' }).click();
  await expect(page.getByText('Match fjernet')).toBeVisible();
  const back = (await unmatched()).find((x) => x.id === tx.id);
  expect(back?.autoMatch).toBe(false);
});

test('a part refund is recorded with a reason and listed (P07), and the tickets print (P05)', async ({ page }) => {
  const orders = (await api<{ items: OrderRow[] }>('GET', `${R}/orders?status=completed`)).items;
  const paid = orders.find((x) => x.payment && x.payment.amountPaidOre - x.payment.amountRefundedOre >= 2000);
  expect(paid, 'a completed order with 20 kr. left to refund').toBeTruthy();
  const { amountPaidOre, amountRefundedOre: before } = paid!.payment!;

  await page.goto(`/merchant/${RID}/orders/${paid!.id}`);
  await expect(page.getByRole('heading', { name: new RegExp(paid!.orderNumber) }).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Refundér' }).click();
  const dialog = topDialog(page);
  await expect(dialog.getByText(`Refundér ${paid!.orderNumber}`)).toBeVisible();
  await expect(dialog).toContainText(`Betalt ${kr(amountPaidOre)}`);
  await expect(dialog).toContainText(`Refunderet indtil nu ${kr(before)}`);
  await expect(dialog).toContainText(`Hele beløbet ${kr(amountPaidOre - before)}`);

  // A reason is required.
  await dialog.getByRole('button', { name: 'Registrér refundering' }).click();
  await expect(dialog.getByText(/årsag/i).first()).toBeVisible();
  await dialog.getByLabel('Delvist beløb').fill('10');
  await dialog.getByRole('combobox').selectOption('quality');
  await dialog.locator('input[name=refund-method]').nth(1).check();
  await dialog.getByRole('textbox').last().fill('E2E kold pizza');
  await dialog.getByRole('button', { name: 'Registrér refundering' }).click();
  await expect(page.getByText(`${kr(1000)} er registreret som refunderet`)).toBeVisible();

  type Detail = { totalOre: number; payment: { amountRefundedOre: number }; refunds: { reason: string }[] };
  const detail = await api<Detail>('GET', `${R}/orders/${paid!.id}`);
  expect(detail.payment.amountRefundedOre).toBe(before + 1000);
  // The method is stored on its own since P07's method field; the reason stays as written.
  expect(detail.refunds.at(-1)?.reason).toBe('Kvalitet: E2E kold pizza');

  await page.goto(`/merchant/${RID}/payments/refunds`);
  await expect(page.getByText(paid!.orderNumber).first()).toBeVisible({ timeout: 25_000 });
  await page
    .getByRole('button', { name: `Detaljer for ${paid!.orderNumber}` })
    .first()
    .click();
  await expect(topDialog(page).getByText('Kvalitet: E2E kold pizza').first()).toBeVisible();

  // Kitchen ticket: items and allergens, never the customer's phone.
  await page.goto(`/merchant/${RID}/orders/${paid!.id}/print?type=kitchen`);
  const ticket = page.locator('[data-print]');
  await expect(ticket).toContainText(paid!.orderNumber, { timeout: 20_000 });
  await expect(ticket).toContainText('Modtaget');
  await expect(ticket).toContainText('ALLERGI');
  expect(await ticket.innerText()).not.toMatch(/\+45|\d{2} \d{2} \d{2} \d{2}/);

  // Order slip: total with VAT, 0 % commission, not a receipt, the refund; a second print says so.
  await page.goto(`/merchant/${RID}/orders/${paid!.id}/print?type=slip`);
  await expect(ticket).toContainText('I ALT', { timeout: 20_000 });
  await expect(ticket).toContainText(kr(detail.totalOre));
  await expect(ticket).toContainText('heraf moms 25 %');
  await expect(ticket).toContainText('Kommission');
  await expect(ticket).toContainText('ikke en kvittering');
  await expect(ticket).toContainText('Refunderet');
  await page.evaluate(() => {
    window.dispatchEvent(new Event('beforeprint'));
    window.dispatchEvent(new Event('afterprint'));
  });
  await expect(ticket).toContainText('GENUDSKRIFT');
});

test('statements list the months, and the terminal page reads in English', async ({ page }) => {
  await page.goto(`/merchant/${RID}/payments/statements`);
  await expect(page.getByRole('main')).toContainText(/november 2026/i, { timeout: 20_000 });
  await page.goto(`/en/merchant/${RID}/payments/terminal`);
  await expect(page.getByRole('tab', { name: /Unmatched/ })).toBeVisible({ timeout: 20_000 });
});
