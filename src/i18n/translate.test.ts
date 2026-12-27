import { describe, expect, it, vi } from 'vitest';
import { paymentBrand, createTranslator, translateDynamic, type Messages, type MessageKey } from './translate';

const messages = {
  cart: { count: '{count, plural, one {# vare} other {# varer}}', hello: 'Hej {name} fra {brand}' },
} as unknown as Messages;
const t = createTranslator(messages);
const key = (k: string) => k as MessageKey;

describe('createTranslator', () => {
  it('interpolates values and the brand name', () => {
    expect(t(key('cart.hello'), { name: 'Mette' })).toBe('Hej Mette fra Restaurant DK');
  });

  it('picks the plural form on exactly 1', () => {
    expect(t(key('cart.count'), { count: 1 })).toBe('1 vare');
    expect(t(key('cart.count'), { count: 0 })).toBe('0 varer');
    expect(t(key('cart.count'), { count: '2,5' })).toBe('2,5 varer');
  });

  it('leaves unknown placeholders and returns the key when missing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(t(key('cart.hello'))).toBe('Hej {name} fra Restaurant DK');
    expect(t(key('nope.missing'))).toBe('nope.missing');
    expect(translateDynamic(t, 'nope.missing', 'Fallback')).toBe('Fallback');
    warn.mockRestore();
  });
});

it('uses the Copenhagen midnight boundary for Vipps', () => {
  expect(paymentBrand(new Date('2027-01-11T22:59:59Z'))).toBe('MobilePay');
  expect(paymentBrand(new Date('2027-01-11T23:00:00Z'))).toBe('Vipps');
});
