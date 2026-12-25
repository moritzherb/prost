import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/* The confetti's dice: one sheet, drawn ahead. Drawn piece by piece as it went off, they made the 4th King of Kings Cup lag. */
const made: { width: number; height: number; stamped: unknown[] }[] = [];
const canvas = () => {
  const c = { width: 0, height: 0, className: '', stamped: [] as unknown[], remove() {}, getContext: () => g };
  const g = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? (k === 'drawImage' ? (from: unknown) => void c.stamped.push(from) : () => ({ addColorStop() {} })),
    set: (o, k: string, v) => ((o[k] = v), true),
  });
  made.push(c);
  return c;
};
let frame: ((now: number) => void) | null = null;
beforeEach(() => {
  made.length = 0;
  vi.stubGlobal('window', { innerWidth: 402, innerHeight: 874, devicePixelRatio: 3, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('document', { createElement: canvas, querySelector: () => null, documentElement: {}, body: { appendChild() {} } });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '#c5f235' }));
  vi.stubGlobal('requestAnimationFrame', (fn: (now: number) => void) => void (frame = fn));
});
afterEach(() => vi.unstubAllGlobals());

it('all dice come from one sheet, made before the confetti goes off', async () => {
  const { confetti, diceSheet } = await import('./fx');
  const sheet = diceSheet()!;
  expect(made).toHaveLength(1);
  confetti();
  expect(made).toHaveLength(2);
  for (let i = 1; i < 30; i++) frame!(performance.now() + i * 16);
  expect(made[1].stamped.length).toBeGreaterThan(100);
  expect(new Set(made[1].stamped)).toEqual(new Set([sheet.canvas]));
  // Every colour a row, every face a column.
  expect([sheet.canvas.width, sheet.canvas.height]).toEqual([6 * 30, sheet.colors.length * 30]);
});
