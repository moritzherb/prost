import { describe, expect, it } from 'vitest';
import { readCircle, type Pt } from './logic';

/** A finger's ring: a wobbly loop round (cx, cy), radius r, starting at the top and overshooting a little. */
function ring(cx: number, cy: number, r: number, wobble = 0.08): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = -Math.PI / 2 + (i / 36) * Math.PI * 2;
    const k = 1 + wobble * Math.sin(i * 1.7);
    pts.push({ x: cx + Math.cos(a) * r * k, y: cy + Math.sin(a) * r * 0.9 * k });
  }
  return pts;
}

describe('Cross Out: a ring round the right number counts', () => {
  const size = 34; // a 10 × 10 board on a phone
  const centre = (cell: number) => [((cell % 10) + 0.5) * size, (Math.floor(cell / 10) + 0.5) * size] as const;

  it('takes a ring a finger draws round one number, even when it reaches the neighbours', () => {
    for (const r of [0.6, 0.9, 1.15, 1.3]) {
      const [x, y] = centre(44);
      const v = readCircle(ring(x, y, r * size), 10, 10, size);
      expect(v, `radius ${r}`).toMatchObject({ ok: true, cell: 44 });
    }
  });

  it('still says no to a ring round a whole block of numbers', () => {
    const [x, y] = centre(44);
    expect(readCircle(ring(x, y, 2.2 * size), 10, 10, size)).toMatchObject({ ok: false, why: 'many' });
  });
});
