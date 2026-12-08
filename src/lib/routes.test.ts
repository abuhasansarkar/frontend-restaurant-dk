import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isKnownPath, TOP_LEVEL_SEGMENTS } from './routes';

/** Folder names at the top of `app/[locale]`, looking through `(group)` folders. */
function topLevelFolders(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .flatMap((e) => (e.name.startsWith('(') ? topLevelFolders(new URL(`${e.name}/`, dir)) : [e.name]))
    .filter((name) => !name.startsWith('['));
}

describe('top-level routes', () => {
  it('match the app folders', () => {
    const folders = topLevelFolders(new URL('../app/%5Blocale%5D/', import.meta.url)).sort();
    expect([...TOP_LEVEL_SEGMENTS].sort()).toEqual(folders);
  });

  it('recognise pages, cities and nothing else', () => {
    expect(isKnownPath('/')).toBe(true);
    expect(isKnownPath('/merchant/x/orders')).toBe(true);
    expect(isKnownPath('/kobenhavn/pizza')).toBe(true);
    expect(isKnownPath('/no-such-page')).toBe(false);
    expect(isKnownPath('/narnia/pizza')).toBe(false);
  });
});
