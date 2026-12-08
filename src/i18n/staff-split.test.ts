import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The root layout sends public pages the dictionary without the staff namespaces (i18n/server.ts),
// so code that public pages render must not use those keys: they would show as raw keys.
const STAFF_KEY = /['"`](merchant|admin|driver|kitchen|design)\.[a-zA-Z]/;
const SRC = join(__dirname, '..');
const PUBLIC_CODE = [
  'components/customer',
  'components/auth',
  'components/ui',
  'components/shell/customer-shell.tsx',
  'components/shell/customer-header.tsx',
  'components/shell/customer-footer.tsx',
  'lib/customer',
  'lib/auth',
  'app/[locale]/(customer)',
  'app/[locale]/(auth)',
  'app/[locale]/404',
];

function files(path: string): string[] {
  const full = join(SRC, path);
  if (statSync(full).isFile()) return [full];
  return readdirSync(full).flatMap((name) => files(join(path, name)));
}

describe('public pages and the staff dictionary', () => {
  it('use no staff namespace', () => {
    const offenders = PUBLIC_CODE.flatMap(files)
      .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts'))
      .filter((f) => STAFF_KEY.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(SRC.length + 1));
    expect(offenders).toEqual([]);
  });
});
