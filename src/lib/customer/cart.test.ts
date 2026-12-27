import { expect, it } from 'vitest';
import { sameAddress, type Cart } from './cart';
const cart = { address: { street: 'Vestergade', houseNo: '10', postcode: '5000' } } as Cart;
it('checks the full house number and postcode before reusing a delivery address', () => {
  expect(sameAddress(cart, 'Vestergade 100, 5000 Odense C')).toBe(false);
  expect(sameAddress(cart, 'Vestergade 10A, 5000 Odense C')).toBe(false);
  expect(sameAddress(cart, 'Vestergade 10, 8000 Aarhus C')).toBe(false);
  expect(sameAddress(cart, 'VESTERGADE 10, 2. th, 5000 Odense C')).toBe(true);
});
