import { describe, expect, it } from 'vitest';
import { supportHeaderFor, type SupportMode } from './support-session';

const RID = '01a25075-6ef2-749f-9e35-855a274df4cd';
const mode: SupportMode = { id: 'sess-1', restaurantId: RID, restaurantName: 'Demo', expiresAt: '2099-01-01T00:00:00Z' };

describe('support session header', () => {
  it("is sent on the session restaurant's merchant routes only", () => {
    expect(supportHeaderFor(`/api/v1/merchant/restaurants/${RID}/menu`, mode)).toBe('sess-1');
    expect(supportHeaderFor(`/api/v1/merchant/restaurants/${RID}`, mode)).toBe('sess-1');
    expect(supportHeaderFor(`/api/v1/merchant/restaurants/${RID.toUpperCase()}/orders`, mode)).toBe('sess-1');
  });

  it('is never sent elsewhere', () => {
    expect(supportHeaderFor('/api/v1/merchant/restaurants/00000000-0000-4000-8000-000000000000/menu', mode)).toBeNull();
    expect(supportHeaderFor('/api/v1/merchant/me', mode)).toBeNull();
    expect(supportHeaderFor(`/api/v1/admin/restaurants/${RID}`, mode)).toBeNull();
    expect(supportHeaderFor(`/api/v1/merchant/restaurants/${RID}/menu`, null)).toBeNull();
  });
});
