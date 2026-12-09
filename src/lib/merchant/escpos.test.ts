import { describe, expect, it } from 'vitest';
import { encodeText, encodeTicket, pair, wrap } from './escpos';

const bytes = (...xs: number[]) => xs;
const includes = (hay: Uint8Array, needle: number[]) => {
  outer: for (let i = 0; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
};

describe('encodeText', () => {
  it('maps Danish letters to code page 865', () => {
    expect(encodeText('æøå ÆØÅ')).toEqual(bytes(0x91, 0x9b, 0x86, 0x20, 0x92, 0x9d, 0x8f));
  });
  it('writes typographic characters as ASCII and unknown ones as "?"', () => {
    expect(String.fromCharCode(...encodeText('2 × Pizza — 89,00 kr. →'))).toBe('2 x Pizza - 89,00 kr. ->');
    expect(encodeText('😀')).toEqual([0x3f]);
  });
});

describe('wrap and pair', () => {
  it('wraps on words and splits words longer than the line', () => {
    expect(wrap('Pizza med ekstra ost', 10)).toEqual(['Pizza med', 'ekstra ost']);
    expect(wrap('Abcdefghijkl', 5)).toEqual(['Abcde', 'fghij', 'kl']);
  });
  it('right-aligns the value to the full width', () => {
    expect(pair('1 Margherita', '89,00 kr.', 32)).toEqual([`1 Margherita${' '.repeat(32 - 12 - 9)}89,00 kr.`]);
    const long = pair('2 Pizza med pepperoni, jalapeños og ekstra ost', '178,00 kr.', 32);
    expect(long.length).toBeGreaterThan(1);
    expect(long.every((l) => l.length <= 32)).toBe(true);
    expect(long.at(-1)!.endsWith('178,00 kr.')).toBe(true);
  });
});

describe('encodeTicket', () => {
  const out = encodeTicket(
    [
      { kind: 'text', text: 'DP-1001', big: true, bold: true },
      { kind: 'rule' },
      { kind: 'pair', left: 'Total', right: '89,00 kr.', bold: true },
      { kind: 'text', text: 'ALLERGI: Gluten', invert: true },
    ],
    32,
  );

  it('starts with init and the Nordic code page and ends with a cut', () => {
    expect([...out.slice(0, 5)]).toEqual([0x1b, 0x40, 0x1b, 0x74, 5]);
    expect([...out.slice(-3)]).toEqual([0x56, 66, 0]);
  });
  it('turns on double size, bold and reverse printing where asked', () => {
    expect(includes(out, [0x1d, 0x21, 0x11])).toBe(true);
    expect(includes(out, [0x1b, 0x45, 1])).toBe(true);
    expect(includes(out, [0x1d, 0x42, 1])).toBe(true);
  });
  it('prints a rule across the paper width', () => {
    expect(includes(out, [...Array(32).fill(0x2d), 0x0a])).toBe(true);
  });
});
