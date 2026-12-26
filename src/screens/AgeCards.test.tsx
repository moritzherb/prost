import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

const laid: string[] = [];
const phone = vi.hoisted(() => ({ native: null as object | null, still: false }));
vi.mock('../lib/native', async (real) => ({ ...(await real<object>()), get native() { return phone.native; } }));
vi.mock('../lib/cardFly', async (real) => ({ ...(await real<object>()), reducedMotion: () => phone.still }));
vi.mock('../lib/themeColor', async (real) => ({ ...(await real<object>()), tintTop: (c: string) => (laid.push(c), () => laid.splice(laid.indexOf(c), 1)) }));

import { lightIconsOn } from '../lib/themeColor';
import { FakeNode, show } from '../testDom';
import AgeCards from './AgeCards';
import { THROW } from './age/throw';

/** What the screen asked to move, and what was done with it. */
let moved: { frames: Keyframe[]; time: KeyframeAnimationOptions; did: string[] }[] = [];

beforeEach(() => {
  laid.length = 0;
  moved = [];
  phone.native = null;
  phone.still = false;
  vi.spyOn(FakeNode.prototype, 'animate').mockImplementation(((frames: Keyframe[], time: KeyframeAnimationOptions) => {
    const did: string[] = [];
    moved.push({ frames, time, did });
    return Object.fromEntries(['pause', 'play', 'finish', 'cancel'].map((k) => [k, () => did.push(k)]));
  }) as never);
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
  await render(<AgeCards young />);
  expect(moved).toHaveLength(4);
});

it('less motion: the die simply lies there', async () => {
  phone.still = true;
  await show(<AgeCards young={false} />);
  expect(moved).toEqual([]);
});
