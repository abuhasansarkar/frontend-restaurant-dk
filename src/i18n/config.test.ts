import { describe, expect, it } from 'vitest';
import { isLocale, localizePath, stripLocale } from './config';

describe('locale paths (11 §5: Danish has no prefix)', () => {
  it('localizes paths', () => {
    expect(localizePath('da', '/cart')).toBe('/cart');
    expect(localizePath('da', 'cart')).toBe('/cart');
    expect(localizePath('en', '/cart')).toBe('/en/cart');
    expect(localizePath('en', '/')).toBe('/en');
    expect(localizePath('da', '/')).toBe('/');
  });

  it('strips a locale prefix', () => {
    expect(stripLocale('/en/cart')).toBe('/cart');
    expect(stripLocale('/en')).toBe('/');
    expect(stripLocale('/da/r/x')).toBe('/r/x');
    expect(stripLocale('/cart')).toBe('/cart');
    expect(stripLocale('/english-food')).toBe('/english-food');
  });

  it('recognises supported locales only', () => {
    expect(isLocale('da')).toBe(true);
    expect(isLocale('en')).toBe(true);
    expect(isLocale('de')).toBe(false);
  });
});
