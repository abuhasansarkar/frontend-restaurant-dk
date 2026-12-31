import { expect, it } from 'vitest';
import { keepPriceNotices, restaurantToSwitch, sameAddress, type Cart } from './cart';
const cart = { address: { street: 'Vestergade', houseNo: '10', postcode: '5000' } } as Cart;
it('checks the full house number and postcode before reusing a delivery address', () => {
  expect(sameAddress(cart, 'Vestergade 100, 5000 Odense C')).toBe(false);
  expect(sameAddress(cart, 'Vestergade 10A, 5000 Odense C')).toBe(false);
  expect(sameAddress(cart, 'Vestergade 10, 8000 Aarhus C')).toBe(false);
  expect(sameAddress(cart, 'VESTERGADE 10, 2. th, 5000 Odense C')).toBe(true);
});

const line = (itemId: string | null, qty = 1, comboId: string | null = null) => ({ itemId, comboId, qty });
const cartOf = (fulfilment: 'delivery' | 'pickup', ...lines: ReturnType<typeof line>[]) =>
  ({
    groups: [
      { restaurant: { id: 'other' }, fulfilment: 'delivery', lines: [line('x')] },
      { restaurant: { id: 'r1' }, fulfilment, lines },
    ],
  }) as Cart;

it('gives a restaurant that is new in the cart the delivery or pickup of the header', () => {
  expect(restaurantToSwitch(cartOf('delivery', line('a')), { itemId: 'a' }, 'pickup')).toBe('r1');
  expect(restaurantToSwitch(cartOf('delivery', line('a', 3)), { itemId: 'a', qty: 3 }, 'pickup')).toBe('r1');
  expect(restaurantToSwitch(cartOf('delivery', line(null, 1, 'c')), { comboId: 'c', qty: 1 }, 'pickup')).toBe('r1');
  expect(restaurantToSwitch(cartOf('pickup', line('a')), { itemId: 'a' }, 'delivery')).toBe('r1');
});

it('leaves a restaurant that has the choice already, or was in the cart before, as it is', () => {
  expect(restaurantToSwitch(cartOf('pickup', line('a')), { itemId: 'a' }, 'pickup')).toBeNull();
  expect(restaurantToSwitch(cartOf('delivery', line('b'), line('a')), { itemId: 'a' }, 'pickup')).toBeNull();
  // The same dish once more: its line grew from 1 to 2.
  expect(restaurantToSwitch(cartOf('delivery', line('a', 2)), { itemId: 'a', qty: 1 }, 'pickup')).toBeNull();
});

it('keeps a changed price in view while the line and that price are still there', () => {
  const issue = (unitPriceOre: number) => ({ code: 'PRICE_CHANGED', blocking: false, lineId: 'l1', reason: 'OFFER_ENDED', unitPriceOre });
  const priced = (unitPriceOre: number, ...issues: object[]) =>
    ({ groups: [{ restaurant: { id: 'r1' }, lines: [{ id: 'l1', unitPriceOre }], issues }] }) as unknown as Cart;
  const told = priced(12_900, issue(12_900));
  expect(keepPriceNotices(undefined, told)).toBe(told);
  // The next answer no longer says it.
  expect(keepPriceNotices(told, priced(12_900)).groups[0]!.issues).toEqual([issue(12_900)]);
  // Told again, changed again, or the line is gone: only what the API says.
  expect(keepPriceNotices(told, told).groups[0]!.issues).toEqual([issue(12_900)]);
  expect(keepPriceNotices(told, priced(9675)).groups[0]!.issues).toEqual([]);
  expect(keepPriceNotices(told, { groups: [] } as unknown as Cart).groups).toEqual([]);
});
