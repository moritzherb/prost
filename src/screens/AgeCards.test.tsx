import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const laid: string[] = [];
const phone = vi.hoisted(() => ({ native: null as object | null, still: false }));
vi.mock('../lib/native', async (real) => ({ ...(await real<object>()), get native() { return phone.native; } }));
vi.mock('../lib/cardFly', async (real) => ({ ...(await real<object>()), reducedMotion: () => phone.still }));
const heard = vi.hoisted(() => [] as string[]);
vi.mock('../lib/fx', async (real) => ({ ...(await real<object>()), sfx: Object.fromEntries(['pop', 'glass', 'ice'].map((k) => [k, () => heard.push(k)])) }));
vi.mock('../lib/themeColor', async (real) => ({ ...(await real<object>()), tintTop: (c: string) => (laid.push(c), () => laid.splice(laid.indexOf(c), 1)) }));

import { lightIconsOn } from '../lib/themeColor';
import { FakeNode, show } from '../testDom';
import AgeCards from './AgeCards';
import { AWAY, BACK } from './age/swap';
import { THROW } from './age/throw';

/** What the screen asked to move, and what was done with it. */
let moved: { on: string; frames: Keyframe[]; time: KeyframeAnimationOptions; did: string[]; a: { currentTime: number; playState: string } }[] = [];

beforeEach(() => {
  laid.length = 0;
  moved = [];
  phone.native = null;
  phone.still = false;
  heard.length = 0;
  vi.spyOn(FakeNode.prototype, 'animate').mockImplementation(function (this: FakeNode, frames: Keyframe[], time: KeyframeAnimationOptions) {
    const did: string[] = [];
    const a = { currentTime: 0, playState: 'running', ...Object.fromEntries(['pause', 'play', 'finish', 'cancel'].map((k) => [k, () => did.push(k)])) };
    moved.push({ on: this.className, frames, time, did, a });
    return a;
  } as never);
});

it('store app: the clock is dark over the light corner cards, and follows the screen again after', async () => {
  phone.native = { platform: 'ios' };
  const { close } = await show(<AgeCards young={false} />);
  expect(laid.map(lightIconsOn)).toEqual([false]);
  await close();
  expect(laid).toEqual([]);
});

it('website: the browser keeps the colour of its own bar', async () => {
  await show(<AgeCards young={false} />);
  expect(laid).toEqual([]);
});

it('the die is thrown once, its pictures and its way in step, and ends exactly where it lies', async () => {
  const { render } = await show(<AgeCards young={false} />);
  await act(async () => {}); // its pictures are there
  const [die, shadow, roll] = moved;
  expect(moved.map((m) => m.did)).toEqual(moved.map(() => ['pause', 'play']));
  expect(new Set(moved.map((m) => m.time.duration)).size).toBe(1);
  for (const m of [die, shadow, roll]) expect(m.frames).toHaveLength(THROW.length);
  // Unseen until it is thrown, and in its place after the last picture without a jump.
  expect(die.frames[0].opacity).toBe(0);
  for (const m of [die, shadow]) expect(m.frames.at(-1)).toMatchObject({ transform: 'translate(0%, 0%) scale(1)', opacity: 1 });
  // "Not yet" doesn't throw it again.
  await render(<AgeCards young />);
  expect(moved.slice(4).filter((m) => ['gate-die', 'gate-roll', 'gate-shadow'].includes(m.on))).toEqual([]);
});

it('the die goes straight on past the glass, never as if it had hit it', () => {
  const [from, to] = [THROW[0], THROW[THROW.length - 1]];
  const [w, h] = [to[0] - from[0], to[1] - from[1]];
  // How far beside the straight line from where it comes in to where it lies, in steps (a die is 2.3 wide).
  const beside = THROW.map(([x, y]) => Math.abs(w * (y - from[1]) - h * (x - from[0])) / Math.hypot(w, h));
  expect(Math.max(...beside)).toBeLessThan(0.5);
});

/** What "Not yet" or "Go back" set moving, by the thing it moves. */
const swap = () => {
  const now = moved.splice(0);
  return Object.fromEntries(now.map((m) => [m.on, m]));
};
const seen = (m: { frames: Keyframe[] }) => m.frames.map((f) => Number(f.opacity ?? 1));

it('"Not yet": the mat comes out from under the glass and lies on it at the end; "Go back" is the same way back', async () => {
  const { render } = await show(<AgeCards young={false} />);
  await act(async () => {});
  swap();
  await render(<AgeCards young />);
  const away = swap();
  await render(<AgeCards young={false} />);
  const back = swap();
  const [glass, drink, mat, lid] = ['gate-glass', 'gate-drink', 'gate-mat', 'gate-mat lid'];

  expect(Object.keys(back).sort()).toEqual(Object.keys(away).sort());
  for (const k in back) expect(back[k].frames).toEqual([...away[k].frames].reverse());
  // It starts as the screen was and ends covered.
  expect([glass, drink, mat, lid].map((k) => seen(away[k])[0])).toEqual([1, 0, 0, 0]);
  expect([glass, drink, mat, lid].map((k) => seen(away[k]).at(-1))).toEqual([0, 1, 0, 1]);
  // Nothing comes out of thin air: in every moment there is a glass to be seen, and one mat.
  const [g, d, m, l] = [glass, drink, mat, lid].map((k) => seen(away[k]));
  g.forEach((_, i) => expect([i, Math.max(g[i], d[i]), Math.max(g[i], m[i], l[i])]).toEqual([i, 1, 1]));
  // The mat changes from under the glass to over it (or back) in the same place.
  const at = l.findIndex((o, i) => o && m[i]);
  expect(at).toBeGreaterThan(0);
  expect(away[lid].frames[at].transform).toBe(away[mat].frames[at].transform);
});

it('"Go back" halfway turns round where things are', async () => {
  const { render } = await show(<AgeCards young={false} />);
  await act(async () => {});
  swap();
  await render(<AgeCards young />);
  const away = swap();
  for (const m of Object.values(away)) m.a.currentTime = AWAY / 4;
  await render(<AgeCards young={false} />);
  for (const m of Object.values(away)) expect(m.did).toContain('cancel');
  for (const m of Object.values(swap())) expect(m.a.currentTime).toBeCloseTo(BACK * 0.75);
});

it('"Go back" is heard as it is seen: ice as the glass is taken, the mat laid down, then the glass on it', async () => {
  const { render, close } = await show(<AgeCards young={false} />);
  await act(async () => {});
  await render(<AgeCards young />);
  for (const m of moved) m.a.currentTime = AWAY;
  await act(async () => void (await new Promise((r) => setTimeout(r, 40))));
  expect(heard.splice(0)).toEqual(['ice', 'glass', 'pop']);
  swap();
  await render(<AgeCards young={false} />);
  const back = swap();
  for (let t = 0; t <= BACK; t += BACK / 10) {
    for (const m of Object.values(back)) m.a.currentTime = t;
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  }
  expect(heard).toEqual(['ice', 'pop', 'glass']);
  await close();
});

it('less motion: the die simply lies there', async () => {
  phone.still = true;
  const { render, box } = await show(<AgeCards young={false} />);
  await render(<AgeCards young />);
  expect(moved).toEqual([]);
  expect(box.querySelectorAll('.gate-pile')[0].className).toContain('young');
});
