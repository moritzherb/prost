import { describe, expect, it } from 'vitest';
import { FIT_MARGIN, fitView } from './GeoMap';

const WORLD = { x: -180, y: -84, w: 360, h: 144 };
const size = { w: 358, h: 270 };
/** Where a map point lands on screen (px) in a view that fills `size` exactly. */
const onScreen = (v: ReturnType<typeof fitView>, p: { x: number; y: number }) => ({ x: ((p.x - v.x) / v.w) * size.w, y: ((p.y - v.y) / v.h) * size.h });

describe('Geo Bee reveal: the map fits the place and every pin', () => {
  it('keeps each pin clear of the edges, with room for its name above and the zoom buttons right', () => {
    // Somalia's star, and two pins far off in West Africa.
    const pts = [{ x: 46, y: -5 }, { x: -10, y: -20 }, { x: 5, y: -21 }];
    const v = fitView(pts, size, WORLD);
    expect(v.w / v.h).toBeCloseTo(size.w / size.h, 5);
    for (const p of pts) {
      const s = onScreen(v, p);
      expect(s.x).toBeGreaterThanOrEqual(FIT_MARGIN.left - 0.01);
      expect(s.x).toBeLessThanOrEqual(size.w - FIT_MARGIN.right + 0.01);
      expect(s.y).toBeGreaterThanOrEqual(FIT_MARGIN.top - 0.01);
      expect(s.y).toBeLessThanOrEqual(size.h - FIT_MARGIN.bottom + 0.01);
    }
  });

  it('never zooms closer than an eighth of the map, nor out past all of it', () => {
    expect(fitView([{ x: 10, y: -50 }], size, WORLD).w).toBeGreaterThanOrEqual(WORLD.w / 8 - 1e-9);
    expect(fitView([{ x: -179, y: -80 }, { x: 179, y: 60 }], size, WORLD).w).toBeLessThanOrEqual(Math.max(WORLD.w, (WORLD.h * size.w) / size.h) + 1e-9);
  });
});
