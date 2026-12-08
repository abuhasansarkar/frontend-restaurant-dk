'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Schemas } from '@/lib/api/client';
import type { paths } from '@/lib/api/schema';
import { restaurantKey } from './orders';

export type DeliveryZone = Schemas['DeliveryZone'];
export type ZoneTestResult = Schemas['DeliveryZoneTestPoint'];
type ZonesPath = '/api/v1/merchant/restaurants/{restaurantId}/delivery-zones';
export type ZoneCreateBody = NonNullable<paths[ZonesPath]['post']['requestBody']>['content']['application/json'];
type ZonePath = '/api/v1/merchant/restaurants/{restaurantId}/delivery-zones/{zoneId}';
export type ZoneUpdateBody = NonNullable<paths[ZonePath]['patch']['requestBody']>['content']['application/json'];
/** What the editor sends for a drawn area: a ring of [lng, lat] or GeoJSON pasted as-is. */
export type ZoneGeometryInput = Extract<ZoneCreateBody, { kind: 'polygon' }>['geojson'];

/** Backend limits (config/zones.ts). */
export const ZONE_LIMITS = {
  zones: 10,
  radiusKm: { min: 0.3, max: 15 },
  feeOre: 20_000,
  minOrderOre: 100_000,
  extraMinutes: 90,
} as const;

export const zonesKey = (rid: string) => ['merchant', rid, 'delivery-zones'] as const;
const path = (rid: string) => ({ params: { path: { restaurantId: rid } } });
const zonePath = (rid: string, zoneId: string) => ({ params: { path: { restaurantId: rid, zoneId } } });

/** Zones in priority order (the lowest number wins where zones overlap). */
export function useDeliveryZones(rid: string) {
  return useQuery({
    queryKey: zonesKey(rid),
    queryFn: async () => (await api.GET('/api/v1/merchant/restaurants/{restaurantId}/delivery-zones', path(rid))).data!.items,
  });
}

/** Writes for M05; each refreshes the zones and the restaurant (whose delivery state depends on them). */
export function useZoneActions(rid: string) {
  const queryClient = useQueryClient();
  const refresh = () => Promise.all([zonesKey(rid), restaurantKey(rid)].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  return {
    async create(body: ZoneCreateBody) {
      const zone = (await api.POST('/api/v1/merchant/restaurants/{restaurantId}/delivery-zones', { ...path(rid), body })).data!;
      await refresh();
      return zone;
    },
    async update(zoneId: string, body: ZoneUpdateBody) {
      await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/delivery-zones/{zoneId}', { ...zonePath(rid, zoneId), body });
      await refresh();
    },
    async remove(zoneId: string) {
      await api.DELETE('/api/v1/merchant/restaurants/{restaurantId}/delivery-zones/{zoneId}', zonePath(rid, zoneId));
      await refresh();
    },
    async setActive(zoneId: string, active: boolean) {
      if (active) await api.POST('/api/v1/merchant/restaurants/{restaurantId}/delivery-zones/{zoneId}/activate', zonePath(rid, zoneId));
      else await api.POST('/api/v1/merchant/restaurants/{restaurantId}/delivery-zones/{zoneId}/deactivate', zonePath(rid, zoneId));
      await refresh();
    },
    /** Renumbers priorities 0…n−1 in the given order; only the zones whose number changes are sent. */
    async reorder(ordered: DeliveryZone[]) {
      try {
        for (const [i, z] of ordered.entries()) {
          if (z.priority === i) continue;
          await api.PATCH('/api/v1/merchant/restaurants/{restaurantId}/delivery-zones/{zoneId}', { ...zonePath(rid, z.id), body: { priority: i } });
        }
      } finally {
        await refresh();
      }
    },
    async testPoint(point: { lat: number; lng: number }) {
      return (await api.POST('/api/v1/merchant/restaurants/{restaurantId}/delivery-zones/test-point', { ...path(rid), body: point })).data!;
    },
  };
}

/** The MultiPolygon's polygons, each a list of rings of [lng, lat]. */
export function zonePolygons(zone: Pick<DeliveryZone, 'geojson'>): number[][][][] {
  return zone.geojson.coordinates as number[][][][];
}

/**
 * Vertex list for the text editor: "lat, lng" per line (the order map apps copy), without the
 * closing point. Null when the shape has holes or several parts and can only be edited as GeoJSON.
 */
export function verticesText(zone: Pick<DeliveryZone, 'geojson'>): string | null {
  const polygons = zonePolygons(zone);
  if (polygons.length !== 1 || polygons[0]!.length !== 1) return null;
  const ring = polygons[0]![0]!;
  return ring
    .slice(0, -1)
    .map(([lng, lat]) => `${lat}, ${lng}`)
    .join('\n');
}

export type ParsedArea = { ok: true; geojson: ZoneGeometryInput } | { ok: false; error: 'tooFew' | 'badLine' | 'badJson'; line?: number };

/** Reads the polygon field: GeoJSON when it starts with "{", otherwise one "lat, lng" per line. */
export function parseArea(text: string): ParsedArea {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    try {
      const value = JSON.parse(trimmed) as { type?: string };
      if (value && ['Polygon', 'MultiPolygon', 'Feature'].includes(value.type ?? '')) return { ok: true, geojson: value as ZoneGeometryInput };
    } catch {
      // falls through
    }
    return { ok: false, error: 'badJson' };
  }
  const ring: [number, number][] = [];
  const lines = trimmed.split(/\r?\n/);
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/.exec(line);
    if (!m) return { ok: false, error: 'badLine', line: i + 1 };
    ring.push([Number(m[2]), Number(m[1])]);
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && ring.length > 1 && first[0] === last[0] && first[1] === last[1]) ring.pop();
  if (ring.length < 3) return { ok: false, error: 'tooFew' };
  return { ok: true, geojson: { type: 'Polygon', coordinates: [[...ring, ring[0]!]] } };
}
