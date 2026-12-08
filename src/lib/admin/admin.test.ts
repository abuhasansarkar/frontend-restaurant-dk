import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ADMIN_PERMISSIONS } from './admin';

/** The backend's grants, read from its source so the two maps can't drift (backend config/permissions.ts). */
function backendGrants(): Record<string, string[]> {
  const source = readFileSync(new URL('../../../../backend/src/config/permissions.ts', import.meta.url), 'utf8');
  const block = source.slice(source.indexOf('const ADMIN_GRANTS'), source.indexOf('};', source.indexOf('const ADMIN_GRANTS')));
  return Object.fromEntries([...block.matchAll(/'(admin\.[\w.]+)':\s*\[([^\]]*)\]/g)].map((m) => [m[1], [...m[2].matchAll(/'(\w+)'/g)].map((r) => r[1])]));
}

describe('admin permissions', () => {
  it('match the backend grants exactly', () => {
    const backend = backendGrants();
    expect(Object.keys(backend).length).toBeGreaterThan(10);
    const frontend = Object.fromEntries(Object.entries(ADMIN_PERMISSIONS).map(([p, roles]) => [p, [...roles].sort()]));
    expect(frontend).toEqual(Object.fromEntries(Object.entries(backend).map(([p, roles]) => [p, roles.sort()])));
  });
});
