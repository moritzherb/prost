import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { t } from '../../i18n';
import type { CountriesData, Point, WorldData } from './logic';

/*
 * The map: our own SVG drawing of the Natural Earth shapes, on a plain equirectangular projection
 * (x = longitude, y = −latitude; on a country map x is squeezed by cos(middle latitude) so the
 * country keeps its shape). The projection is exact both ways, so a tap turns back into the very
 * latitude and longitude it shows. Drag to pan, pinch or scroll to zoom, tap to put the pin.
 */

export interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Pin extends Point {
  color: string;
  label?: string;
  /** The place itself (a star instead of a pin). */
  goal?: boolean;
}

const MAX_ZOOM = 16;
/** A press that moves less than this (px) is a tap, not a drag. */
const TAP_PX = 8;

/** Screen room kept free round the fitted pins (px): a pin and its name stand above its point, the zoom buttons on the right. */
export const FIT_MARGIN = { top: 52, right: 64, bottom: 18, left: 22 };

/**
 * The view that shows every point (map units) on a `size` px screen, inside FIT_MARGIN: never
 * closer than an eighth of the map, never more than the whole map.
 */
export function fitView(pts: { x: number; y: number }[], size: { w: number; h: number }, base: View): View {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w0 = Math.max(...xs) - minX;
  const h0 = Math.max(...ys) - minY;
  const m = FIT_MARGIN;
  const roomW = Math.max(40, size.w - m.left - m.right);
  const roomH = Math.max(40, size.h - m.top - m.bottom);
  // Map units per screen pixel: everything fits, not closer than an eighth of the map, not wider than all of it.
  let u = Math.max(w0 / roomW, h0 / roomH, base.w / 8 / size.w, base.h / 8 / size.h);
  u = Math.min(u, Math.max(base.w / size.w, base.h / size.h));
  // The points in the middle of the free room.
  const x = minX - (m.left + (roomW - w0 / u) / 2) * u;
  const y = minY - (m.top + (roomH - h0 / u) / 2) * u;
  return { x, y, w: size.w * u, h: size.h * u };
}

export default function GeoMap({ mode, world, countries, pins, highlight, lines, onPlace, label }: {
  mode: string;
  world: WorldData;
  countries: CountriesData;
  pins: Pin[];
  /** World mode, the round's country (shown at the reveal). */
  highlight?: string;
  /** From each pin to the place (country mode, at the reveal). */
  lines?: [Point, Point, string][];
  /** Tapping places the pin; omitted: look only. */
  onPlace?: (p: Point) => void;
  label: string;
}) {
  const map = countries.c[mode] ?? null;
  // The projection: degrees to map units and back.
  const kx = map ? Math.cos((((map.box[1] + map.box[3]) / 2) * Math.PI) / 180) : 1;
  const project = (p: Point) => ({ x: p.lon * kx, y: -p.lat });
  const unproject = (x: number, y: number): Point => ({ lat: Math.max(-90, Math.min(90, -y)), lon: Math.max(-180, Math.min(180, x / kx)) });

  const base: View = useMemo(() => {
    if (!map) return { x: -180, y: -84, w: 360, h: 144 };
    const [w, s, e, n] = map.box;
    const pad = 0.06;
    const W = (e - w) * kx;
    const H = n - s;
    return { x: w * kx - W * pad, y: -n - H * pad, w: W * (1 + 2 * pad), h: H * (1 + 2 * pad) };
    // kx follows from map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  // The start view: the whole map, except that a map wider than the screen (the world on a phone held
  // upright) fills the height instead, centred on Europe and Africa; the rest is a drag away.
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const aspect = size.h ? Math.round((size.w / size.h) * 100) / 100 : 0;
  // Measured before the first paint, so the map never shows a frame at the wrong zoom.
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) setSize((s) => (s.w === Math.round(r.width) && s.h === Math.round(r.height) ? s : { w: Math.round(r.width), h: Math.round(r.height) }));
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  // At the reveal: everything that matters (the pins and the place) in view.
  const fitKey = onPlace ? '' : JSON.stringify([pins.map((p) => [p.lat, p.lon]), highlight]);
  const home: View = useMemo(() => {
    if (fitKey && aspect) {
      const pts = pins.map(project);
      const c = highlight ? world.c.find((x) => x.id === highlight) : null;
      for (const r of c?.r ?? []) for (let i = 0; i < r.length; i += 2) pts.push({ x: r[i] / world.k, y: -r[i + 1] / world.k });
      if (pts.length) {
        return fitView(pts, size, base);
      }
    }
    if (!aspect || base.w / base.h <= aspect * 1.25) return base;
    const w = Math.max(base.w / MAX_ZOOM, base.h * aspect);
    const cx = map ? base.x + base.w / 2 : 12;
    return { x: Math.max(base.x, Math.min(base.x + base.w - w, cx - w / 2)), y: base.y, w, h: base.h };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, aspect, size, fitKey]);
  const [view, setView] = useState(base);
  // Before paint: a round's map (or its reveal, fitted to the pins) shows at once in its own view.
  useLayoutEffect(() => setView(home), [home]);

  // Every shape once, as SVG paths (the world: about 10 000 points).
  const shapes = useMemo(() => {
    const k = map ? countries.k : world.k;
    const path = (r: number[]) => {
      let d = '';
      for (let i = 0; i < r.length; i += 2) d += `${i ? 'L' : 'M'}${((r[i] / k) * kx).toFixed(3)} ${(-r[i + 1] / k).toFixed(3)}`;
      return d + 'Z';
    };
    if (map) return [{ id: mode, d: map.r.map(path).join('') }];
    return world.c.map((c) => ({ id: c.id, d: c.r.map(path).join('') }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, world, countries]);

  const svg = useRef<SVGSVGElement>(null);
  // Screen pixels to map units (the SVG keeps its aspect ratio, so one CTM does it).
  const toMap = (cx: number, cy: number) => {
    const el = svg.current;
    const m = el?.getScreenCTM();
    if (!el || !m) return { x: 0, y: 0 };
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  // Map units per screen pixel, for sizes that stay the same on screen whatever the zoom.
  const [px, setPx] = useState(1);
  // Before paint too: at px 1 the pins would show huge for a frame.
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width && r.height) setPx(Math.max(view.w / r.width, view.h / r.height));
  }, [view]);

  const clamp = (v: View): View => {
    const w = Math.max(base.w / MAX_ZOOM, Math.min(base.w, v.w));
    const h = (w / v.w) * v.h;
    // Keep part of the map on screen.
    const x = Math.max(base.x - w / 2, Math.min(base.x + base.w - w / 2, v.x));
    const y = Math.max(base.y - h / 2, Math.min(base.y + base.h - h / 2, v.y));
    return { x, y, w, h };
  };
  const zoomAt = (v: View, at: { x: number; y: number }, f: number): View => {
    const w = Math.max(base.w / MAX_ZOOM, Math.min(base.w, v.w / f));
    const g = v.w / w;
    return clamp({ x: at.x - (at.x - v.x) / g, y: at.y - (at.y - v.y) / g, w, h: v.h / g });
  };

  // Gestures: one finger drags (or taps), two pinch.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; start: { x: number; y: number }; view: View; pinch?: { d: number; mid: { x: number; y: number } } } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const begin = () => {
    const pts = [...pointers.current.values()];
    const g = { moved: gesture.current?.moved ?? false, start: pts[0], view: viewRef.current } as NonNullable<typeof gesture.current>;
    if (pts.length >= 2) g.pinch = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), mid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 } };
    gesture.current = g;
  };
  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) gesture.current = null;
    begin();
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    const r = svg.current?.getBoundingClientRect();
    if (!r) return;
    // Map units per screen pixel in the view the gesture started from (the SVG is centred: meet).
    const scale = Math.max(g.view.w / r.width, g.view.h / r.height);
    if (g.pinch && pts.length >= 2) {
      g.moved = true;
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      // The map point under the fingers' first middle stays under their middle now.
      const anchor = { x: g.view.x + g.view.w / 2 + (g.pinch.mid.x - r.left - r.width / 2) * scale, y: g.view.y + g.view.h / 2 + (g.pinch.mid.y - r.top - r.height / 2) * scale };
      const w = Math.max(base.w / MAX_ZOOM, Math.min(base.w, (g.view.w * g.pinch.d) / (d || 1)));
      const f = w / g.view.w;
      const h = g.view.h * f;
      const s2 = scale * f;
      setView(clamp({ x: anchor.x - (mid.x - r.left - r.width / 2) * s2 - w / 2, y: anchor.y - (mid.y - r.top - r.height / 2) * s2 - h / 2, w, h }));
      return;
    }
    const dx = e.clientX - g.start.x;
    const dy = e.clientY - g.start.y;
    if (!g.moved && Math.hypot(dx, dy) < TAP_PX) return;
    g.moved = true;
    setView(clamp({ ...g.view, x: g.view.x - dx * scale, y: g.view.y - dy * scale }));
  };
  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    const single = pointers.current.size === 1;
    pointers.current.delete(e.pointerId);
    if (single && g && !g.moved && onPlace && e.type === 'pointerup') {
      const m = toMap(e.clientX, e.clientY);
      onPlace(unproject(m.x, m.y));
    }
    if (pointers.current.size) begin();
    else gesture.current = null;
  };
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    // Not a React handler: it must be able to stop the page scrolling.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const at = toMap(e.clientX, e.clientY);
      setView((v) => zoomAt(v, at, Math.exp(-e.deltaY * 0.0018)));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  const zoomBy = (f: number) => setView((v) => zoomAt(v, { x: v.x + v.w / 2, y: v.y + v.h / 2 }, f));
  return (
    <div ref={wrap} className={`gb-map${onPlace ? ' placing' : ''}`}>
      <svg
        ref={svg}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="application"
        aria-label={label}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <rect x={base.x - base.w} y={base.y - base.h} width={base.w * 3} height={base.h * 3} className="gb-sea" />
        {shapes.map((s) => (
          <path key={s.id} d={s.d} className={`gb-land${highlight === s.id ? ' goal' : ''}`} vectorEffect="non-scaling-stroke" />
        ))}
        {lines?.map(([a, b, c], i) => {
          const pa = project(a);
          const pb = project(b);
          return <line key={i} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke={c} strokeWidth={2} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />;
        })}
        {pins.map((p, i) => {
          const at = project(p);
          return p.goal ? (
            <g key={i} transform={`translate(${at.x} ${at.y}) scale(${px})`} className="gb-goal">
              <circle r="11" />
              <path d="M0 -7 2 -2.2 7.2 -2.2 3 1 4.6 6 0 3 -4.6 6 -3 1 -7.2 -2.2 -2 -2.2Z" />
            </g>
          ) : (
            <g key={i} transform={`translate(${at.x} ${at.y}) scale(${px})`} className="gb-pin" style={{ '--pin': p.color } as CSSProperties}>
              <path d="M0 0C-2 -6 -9 -10 -9 -17A9 9 0 0 1 9 -17C9 -10 2 -6 0 0Z" />
              <circle cy="-17" r="3.4" />
              {p.label && (
                <text y="-30" textAnchor="middle">
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="gb-zoom">
        <button type="button" onClick={() => zoomBy(1.6)} aria-label={t('Zoom in')}>
          +
        </button>
        <button type="button" onClick={() => zoomBy(1 / 1.6)} aria-label={t('Zoom out')}>
          −
        </button>
        <button type="button" onClick={() => setView(home)} aria-label={t('Whole map')}>
          ⤢
        </button>
      </div>
    </div>
  );
}
