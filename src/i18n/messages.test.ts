import { describe, expect, it } from 'vitest';
import da from './messages/da.json';
import en from './messages/en.json';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(key, v);
    else for (const [kk, vv] of flatten(v, key)) out.set(kk, vv);
  }
  return out;
}

/** Placeholder names in a message: `{name}` and the `{count, plural, …}` argument. */
const placeholders = (text: string) => new Set([...text.matchAll(/\{(\w+)(?:\}|, plural,)/g)].map((m) => m[1]));

const daKeys = flatten(da as Tree);
const enKeys = flatten(en as Tree);

describe('dictionaries', () => {
  it('have the same keys in Danish and English', () => {
    expect([...daKeys.keys()].filter((k) => !enKeys.has(k))).toEqual([]);
    expect([...enKeys.keys()].filter((k) => !daKeys.has(k))).toEqual([]);
  });

  it('have no empty messages', () => {
    const empty = [...daKeys, ...enKeys].filter(([, v]) => v.trim() === '').map(([k]) => k);
    expect(empty).toEqual([]);
  });

  it('use the same placeholders in both languages', () => {
    const mismatched = [...daKeys]
      .filter(([k]) => enKeys.has(k))
      .filter(([k, v]) => {
        const a = placeholders(v);
        const b = placeholders(enKeys.get(k)!);
        return a.size !== b.size || [...a].some((p) => !b.has(p));
      })
      .map(([k]) => k);
    expect(mismatched).toEqual([]);
  });

  it('only use the plural form the translator supports', () => {
    const supported = /\{\w+, plural, one \{[^{}]*\} other \{[^{}]*\}\}/g;
    const bad = [...daKeys, ...enKeys].filter(([, v]) => v.includes(', plural,') && v.replace(supported, '').includes(', plural,')).map(([k]) => k);
    expect(bad).toEqual([]);
  });
});
