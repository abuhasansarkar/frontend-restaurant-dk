'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Minus, Plus, Search } from 'lucide-react';
import { IconButton } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n/client';

/**
 * A small dependency-free map: raster tiles (OpenStreetMap by default; set NEXT_PUBLIC_MAP_TILE_URL
 * to a provider you have an agreement with in production), markers, drag to pan, zoom buttons,
 * double-click, Ctrl/⌘ + wheel and the keyboard (arrows, + and −). The list next to it carries
 * the same information, so the map is an aid, never the only way to pick a restaurant.
 */

const TILE = 256;
const MIN_ZOOM = 3;
const MAX_ZOOM = 18;
const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
/** MapTiler's terms ask for its own credit next to OpenStreetMap's. */
const FROM_MAPTILER = TILE_URL.startsWith('https://api.maptiler.com/');
const COPENHAGEN = { lat: 55.6761, lng: 12.5683 };

export interface LatLng {
  lat: number;
  lng: number;
}
interface View extends LatLng {
  z: number;
}

export interface MapMarker extends LatLng {
  id: string;
  /** Name shown next to the dot on hover, focus and selection. */
  label: string;
  /** Accessible name of the pin button. */
  title: string;
  dimmed?: boolean;
}

/** Web Mercator: degrees → world pixels at zoom z. */
function project({ lat, lng }: LatLng, z: number) {
  const scale = TILE * 2 ** z;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale };
}

function unproject(x: number, y: number, z: number): LatLng {
  const scale = TILE * 2 ** z;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  return { lat: (180 / Math.PI) * Math.atan(Math.sinh(n)), lng: (x / scale) * 360 - 180 };
}

/** The largest zoom (≤ 16) that shows every point with some margin. */
function fit(points: LatLng[], w: number, h: number, margin = { x: 96, y: 112 }): View {
  if (!points.length) return { ...COPENHAGEN, z: 12 };
  for (let z = 16; z > MIN_ZOOM; z--) {
    const px = points.map((p) => project(p, z));
    const xs = px.map((p) => p.x);
    const ys = px.map((p) => p.y);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    if (maxX - minX <= w - margin.x && maxY - minY <= h - margin.y) return { ...unproject((minX + maxX) / 2, (minY + maxY) / 2, z), z };
  }
  return { ...points[0]!, z: MIN_ZOOM };
}

/** Dot buttons are 24 px squares whose boxes never overlap (WCAG 2.5.8 target size); 2 px to spare. */
const DOT_GAP = 26;

/**
 * Dots that would sit on top of each other (same address, or very close at this zoom) are fanned
 * out in rings around their spot, so each one can still be hovered and clicked.
 */
function spread<T extends { left: number; top: number }>(dots: T[]): T[] {
  const placed: { left: number; top: number }[] = [];
  const free = (p: { left: number; top: number }) => !placed.some((q) => Math.max(Math.abs(q.left - p.left), Math.abs(q.top - p.top)) < DOT_GAP);
  return dots.map((d) => {
    let p = { left: d.left, top: d.top };
    for (let ring = 1; ring <= 4 && !free(p); ring++) {
      const r = ring * (DOT_GAP + 4);
      const steps = 8 * ring;
      for (let i = 0; i < steps; i++) {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / steps;
        p = { left: d.left + r * Math.cos(angle), top: d.top + r * Math.sin(angle) };
        if (free(p)) break;
      }
    }
    placed.push(p);
    return { ...d, ...p };
  });
}

export function TileMap({
  markers,
  here,
  selectedId,
  onSelect,
  label,
  className,
  onSearchArea,
  focus,
}: {
  markers: MapMarker[];
  /** The customer's address. */
  here?: LatLng | null;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  label: string;
  className?: string;
  /** Shows "Search this area" once the user has panned or zoomed away; called with the map's centre. */
  onSearchArea?: (center: LatLng) => void;
  /** Fit around this point instead of `here` (after searching another area). */
  focus?: LatLng | null;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [userView, setUserView] = useState<View | null>(null);
  const [searched, setSearched] = useState<View | null>(null);
  const anchorPoint = focus ?? here;

  // A new set of points re-fits the map (and forgets where the user had panned to).
  const fitKey = [...markers.map((m) => `${m.id}:${m.lat},${m.lng}`), anchorPoint ? `${anchorPoint.lat},${anchorPoint.lng}` : ''].join('|');
  const [seenKey, setSeenKey] = useState(fitKey);
  if (seenKey !== fitKey) {
    setSeenKey(fitKey);
    setUserView(null);
    setSearched(null);
  }

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ w: Math.round(entry.contentRect.width), h: Math.round(entry.contentRect.height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fitted = useMemo(
    () => (size.w ? fit([...markers, ...(anchorPoint ? [anchorPoint] : [])], size.w, size.h, size.w < 520 ? { x: 32, y: 40 } : undefined) : null),
    // fitKey stands for markers + here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fitKey, size.w, size.h],
  );
  const view = userView ?? fitted;

  // "Search this area" appears after a zoom or a pan of more than ~a fifth of the map since the last fit or search.
  const base = searched ?? fitted;
  const awayFromBase = (() => {
    if (!onSearchArea || !userView || !base) return false;
    if (userView.z !== base.z) return true;
    const a = project(userView, userView.z);
    const b = project(base, userView.z);
    return Math.hypot(a.x - b.x, a.y - b.y) > Math.min(size.w, size.h) / 5;
  })();

  const zoomBy = (delta: number) => {
    if (!view) return;
    setUserView({ ...view, z: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.z + delta)) });
  };
  const panBy = (dx: number, dy: number) => {
    if (!view) return;
    const c = project(view, view.z);
    setUserView({ ...unproject(c.x + dx, c.y + dy, view.z), z: view.z });
  };

  // Ctrl/⌘ + wheel zooms; a plain wheel keeps scrolling the page.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setUserView((prev) => {
        const base = prev ?? fitted;
        if (!base) return prev;
        return { ...base, z: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, base.z + (e.deltaY < 0 ? 1 : -1))) };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [fitted]);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!view || (e.target as HTMLElement).closest('button, a')) return;
    const c = project(view, view.z);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !view) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    setUserView({ ...unproject(d.cx - dx, d.cy - dy, view.z), z: view.z });
  }
  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === e.pointerId) drag.current = null;
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    const step = 96;
    const moves: Record<string, () => void> = {
      ArrowLeft: () => panBy(-step, 0),
      ArrowRight: () => panBy(step, 0),
      ArrowUp: () => panBy(0, -step),
      ArrowDown: () => panBy(0, step),
      '+': () => zoomBy(1),
      '=': () => zoomBy(1),
      '-': () => zoomBy(-1),
    };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      move();
    }
  }

  const tiles: { key: string; src: string; left: number; top: number }[] = [];
  let origin = { x: 0, y: 0 };
  if (view && size.w) {
    const c = project(view, view.z);
    origin = { x: c.x - size.w / 2, y: c.y - size.h / 2 };
    const n = 2 ** view.z;
    const [x0, x1] = [Math.floor(origin.x / TILE), Math.floor((origin.x + size.w) / TILE)];
    const [y0, y1] = [Math.floor(origin.y / TILE), Math.floor((origin.y + size.h) / TILE)];
    for (let ty = Math.max(0, y0); ty <= Math.min(n - 1, y1); ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const wx = ((tx % n) + n) % n;
        tiles.push({
          key: `${view.z}/${tx}/${ty}`,
          src: TILE_URL.replace('{z}', String(view.z)).replace('{x}', String(wx)).replace('{y}', String(ty)),
          left: tx * TILE - origin.x,
          top: ty * TILE - origin.y,
        });
      }
    }
  }
  const at = (p: LatLng) => {
    const px = project(p, view!.z);
    return { left: px.x - origin.x, top: px.y - origin.y };
  };

  return (
    <div className={cn('relative overflow-hidden rounded-xl border border-border-subtle bg-surface-sunken', className)}>
      <div
        ref={box}
        role="region"
        aria-label={label}
        aria-roledescription={t('customer.map.roleDescription')}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => !(e.target as HTMLElement).closest('button, a') && zoomBy(1)}
        onKeyDown={onKeyDown}
        className="absolute inset-0 cursor-grab touch-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 active:cursor-grabbing"
      >
        {tiles.map((tile) => (
          // Map tiles are plain images from the tile server (no Next image optimisation).
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={tile.key}
            src={tile.src}
            alt=""
            draggable={false}
            width={TILE}
            height={TILE}
            className="pointer-events-none absolute max-w-none"
            style={{ left: tile.left, top: tile.top, width: TILE, height: TILE }}
          />
        ))}
        {view && size.w && here ? (
          <span aria-hidden className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2" style={at(here)}>
            <span className="block size-4 rounded-full border-2 border-white bg-info shadow-e2 ring-4 ring-info/25" />
          </span>
        ) : null}
        {view && size.w
          ? spread(markers.map((m) => ({ m, ...at(m) }))).map(({ m, left, top }, index) => {
              const selected = m.id === selectedId;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-label={m.title}
                  aria-pressed={selected}
                  onClick={() => onSelect?.(m.id)}
                  className={cn(
                    'group absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none hover:z-30 focus-visible:z-30',
                    selected ? 'z-20' : 'z-10',
                  )}
                  style={{ left, top }}
                >
                  {/* The dot: bigger and darker when selected, grey when the restaurant is closed. */}
                  <span
                    aria-hidden
                    style={{ animationDelay: `${Math.min(index, 20) * 30}ms` }}
                    className={cn(
                      'block animate-dot-in rounded-full border-2 border-white shadow-e2 transition-[width,height,background-color,box-shadow] duration-200 ease-out-soft',
                      'group-focus-visible:ring-2 group-focus-visible:ring-brand-600 group-focus-visible:ring-offset-1',
                      selected ? 'size-5 bg-ink-900 ring-4 ring-ink-900/20' : cn('size-3.5 group-hover:size-4.5', m.dimmed ? 'bg-ink-500' : 'bg-brand-700'),
                    )}
                  />
                  {/* The name: shown on hover/focus, and kept on the selected dot (so it works on touch too). */}
                  <span
                    aria-hidden
                    className={cn(
                      'pointer-events-none absolute bottom-full left-1/2 mb-1 max-w-44 -translate-x-1/2 truncate rounded-md px-2 py-1 text-caption font-semibold whitespace-nowrap shadow-e2 transition-[opacity,translate,scale] duration-200 ease-out-soft',
                      selected ? 'bg-ink-900 text-white' : 'bg-surface text-ink-900 ring-1 ring-border-subtle',
                      selected
                        ? 'translate-y-0 scale-100 opacity-100'
                        : 'translate-y-1 scale-95 opacity-0 group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:scale-100 group-focus-visible:opacity-100',
                    )}
                  >
                    {m.label}
                  </span>
                </button>
              );
            })
          : null}
      </div>
      {awayFromBase && view ? (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-30 flex justify-center">
          <button
            type="button"
            onClick={() => {
              setSearched(view);
              onSearchArea?.({ lat: view.lat, lng: view.lng });
            }}
            className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded-full bg-ink-900 px-4 text-caption font-semibold text-white shadow-e3 hover:bg-ink-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            <Search aria-hidden className="size-4" />
            {t('customer.map.searchArea')}
          </button>
        </div>
      ) : null}
      <div className="absolute top-3 right-3 z-30 flex flex-col overflow-hidden rounded-md border border-border-subtle bg-surface shadow-e2">
        <IconButton size="sm" label={t('customer.map.zoomIn')} onClick={() => zoomBy(1)} className="rounded-none">
          <Plus aria-hidden />
        </IconButton>
        <IconButton size="sm" label={t('customer.map.zoomOut')} onClick={() => zoomBy(-1)} className="rounded-none border-t border-border-subtle">
          <Minus aria-hidden />
        </IconButton>
      </div>
      <p className="absolute right-0 bottom-0 z-30 bg-surface/85 px-1.5 py-0.5 text-[0.6875rem] text-ink-700">
        {FROM_MAPTILER ? (
          <>
            ©{' '}
            <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
              MapTiler
            </a>{' '}
          </>
        ) : null}
        ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
          OpenStreetMap
        </a>
      </p>
    </div>
  );
}
