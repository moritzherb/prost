import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeNode, fire, phone, show } from '../../testDom';
import { AppProvider } from '../../state/AppState';
import { BigDie } from './bits';
import { BOARDS } from './boards';
import { drawDie } from './die3d';
import Party from './Party';
import { Scene } from './scene';

// How much Party draws, and when: too much at once is what made it stutter.

const players = ['Anna', 'Ben'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));
const count = { fill: 0, stroke: 0, clearRect: 0 };
let canvases: Set<{ width: number; height: number }>;
/** A field's picture is 200 × 218, at twice the pixels. */
const fieldPictures = () => [...canvases].filter((c) => c.width === 400 && c.height === 436).length;

const pen = (canvas: unknown): CanvasRenderingContext2D =>
  new Proxy({ canvas } as Record<string, unknown>, {
    get: (o, k: string) => {
      if (k in o) return o[k];
      if (k in count) return () => void count[k as keyof typeof count]++;
      if (k === 'measureText') return (s: string) => ({ width: s.length });
      if (k === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      return k.startsWith('create') ? () => ({ addColorStop() {} }) : () => {};
    },
  }) as never;

beforeEach(() => {
  phone.clear();
  canvases = new Set();
  Object.assign(count, { fill: 0, stroke: 0, clearRect: 0 });
  vi.stubGlobal('Path2D', function () {
    return pen(null);
  });
  vi.spyOn(FakeNode.prototype, 'getContext').mockImplementation(function (this: FakeNode) {
    canvases.add(this as never);
    return pen(this) as never;
  });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'fonts');
});

it('the field pictures are ready before the game starts, so the first tap draws none', async () => {
  const s = await show(
    <AppProvider>
      <Party players={players} exit={() => {}} />
    </AppProvider>,
  );
  await s.wait(3000);
  expect(fieldPictures()).toBe(BOARDS[0].fields.length);
  s.tap(/Let’s go/);
  await s.wait(1000);
  expect(s.has('Roll the die')).toBe(true);
  expect(fieldPictures()).toBe(BOARDS[0].fields.length);
  await s.close();
});

it('no pictures are prepared while the setup is being scrolled', async () => {
  const s = await show(
    <AppProvider>
      <Party players={players} exit={() => {}} />
    </AppProvider>,
  );
  for (let i = 0; i < 20; i++) {
    fire(document.body as never, 'scroll');
    await s.wait(100);
  }
  expect(fieldPictures()).toBe(0);
  await s.wait(3000);
  expect(fieldPictures()).toBe(BOARDS[0].fields.length);
  await s.close();
});

it('leaving the setup stops preparing pictures', async () => {
  const s = await show(
    <AppProvider>
      <Party players={players} exit={() => {}} />
    </AppProvider>,
  );
  await s.wait(400);
  await s.close();
  const n = fieldPictures();
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(BOARDS[0].fields.length);
  await vi.advanceTimersByTimeAsync(3000);
  expect(fieldPictures()).toBe(n);
});

it('pictures drawn before the app’s type has loaded are drawn again with it, and only then', async () => {
  let loaded = false;
  let load = () => {};
  const wait = new Promise<void>((ok) => (load = ok));
  Object.assign(document, { fonts: { check: () => loaded, load: () => wait } });
  const board = { ...BOARDS[0] };
  const labels = board.fields.map(() => 'x');
  const scene = new Scene(document.createElement('canvas'));
  scene.setBoard(board, labels);
  scene.showAll();
  await vi.advanceTimersByTimeAsync(100);
  const before = fieldPictures();
  expect(before).toBeGreaterThan(0);
  loaded = true;
  load();
  await vi.advanceTimersByTimeAsync(100);
  expect(fieldPictures()).toBe(before * 2);
  scene.setBoard(board, labels);
  await vi.advanceTimersByTimeAsync(100);
  expect(fieldPictures()).toBe(before * 2);
  scene.destroy();
});

it('a picture of the thrown die takes fewer than 500 shapes, no outlines and no pixels to spare', async () => {
  const s = await show(<BigDie value={3} flip={1} />);
  await s.wait(1600);
  expect(count.clearRect).toBeGreaterThan(50);
  expect([...canvases].map((c) => c.width)).toEqual([778]);
  expect(count.stroke).toBe(0);
  expect(count.fill / count.clearRect).toBeLessThan(500);
  await s.close();
});

it('the dice of the other games are drawn as before, each part with its outline', () => {
  drawDie(pen(null), 240, 0, 0, 0);
  // The front face alone faces you: 13 × 13 parts and one pip, and the rounded edges round it.
  expect(count.stroke).toBeGreaterThan(169);
  expect(count.fill).toBe(count.stroke + 1);
});
