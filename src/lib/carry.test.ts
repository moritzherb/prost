import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode } from '../testDom';
import { carry } from './carry';
import { bezier } from './tween';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const FRAME = 1000 / 60;
type Way = { x: string; offset: number; easing: string }[];

/**
 * An element, and what a phone shows of it: each way handed to its animator counts from its start
 * time on, but is on screen only `late` ms later. The animator's clock stands at the last picture's
 * time, up to `behind` ms before the script's.
 */
function phone(behind = 0) {
  const el = new FakeNode(1, 'DIV');
  const ways: { run: { startTime: number }; seen: number; at: (ms: number) => number }[] = [{ run: { startTime: 0 }, seen: 0, at: () => 0 }];
  let late = 30;
  Object.assign(el, {
    animate(way: Way, { duration: ms, fill }: { duration: number; fill?: string }) {
      const px = way.map((k) => parseFloat(k.x));
      const at = (t: number) => {
        // Not begun yet, it shows the element's own style, which is the end of the way already.
        if (t < 0) return fill === 'backwards' ? px[0] : px[px.length - 1];
        const k = Math.min(1, t / ms);
        const i = Math.max(0, way.slice(1).findIndex((w) => w.offset >= k));
        const [a, b] = [way[i], way[i + 1]];
        const n = /cubic-bezier\((.*)\)/.exec(a.easing)?.[1].split(',').map(Number) as [number, number, number, number] | undefined;
        const along = (k - a.offset) / (b.offset - a.offset);
        return px[i] + (px[i + 1] - px[i]) * (n ? bezier(...n)(along) : along);
      };
      const run = { startTime: performance.now(), cancel() {} };
      ways.push({ run, seen: performance.now() + late, at });
      return run;
    },
  });
  return {
    el: el as unknown as HTMLElement,
    late: (ms: number) => void (late = ms),
    /** Where it is on screen now. */
    now: () => {
      const w = [...ways].reverse().find((v) => v.seen <= performance.now())!;
      return w.at(performance.now() - behind - w.run.startTime);
    },
  };
}

/** How far the finger went with every 60th of a second, off the owner's iPhone (screen recordings, 2026-12-25). */
const FINGERS = {
  quick: [3, 8, 15, 18, 16, 12],
  hard: [10, 25, 35, 30],
  slow: [4, 4, 4, 3, 3, 3, 3, 2, 3, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3],
  'slow, then quick': [2, 2, 2, 2, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 3, 3, 4, 6, 9, 17, 17],
};

/** The finger's way sent to the page `hz` times a second, let go on the way to the next page, and how far the page moved in every picture. */
function swipe(steps: number[], hz: number) {
  const p = phone();
  const page = carry((x) => [[p.el, { x: `${x}` } as object]]);
  const every = 60 / hz;
  const pictures = [0];
  const picture = () => (vi.advanceTimersByTime(FRAME), pictures.push(p.now()));
  let x = 0;
  steps.forEach((step, i) => {
    x += step;
    if (i % every === 0) page.follow(x, i ? undefined : step / FRAME);
    picture();
  });
  // The iPhone is late with this one: it stood still for three to four pictures here.
  p.late(65);
  const letGo = pictures.length;
  page.rest(402);
  for (let i = 0; i < 40; i++) picture();
  return { moved: pictures.slice(1).map((at, i) => at - pictures[i]), end: pictures.at(-1)!, letGo };
}

describe.each(Object.entries(FINGERS))('a %s swipe', (_, steps) => {
  it.each([60, 30])('goes on evenly from the finger to the next page (%i touches a second)', (hz) => {
    const { moved, end, letGo } = swipe(steps, hz);
    expect(end).toBeCloseTo(402, 0);
    const jump = Math.max(...moved.slice(1).map((m, i) => Math.abs(m - moved[i])));
    // Drawn by a script it was 160 to 200 px from one picture to the next.
    expect(jump).toBeLessThan(Math.max(9, 1.2 * Math.max(...steps)));
    // It never turns back, and from the finger letting go until it is there it never stands still.
    expect(Math.min(...moved)).toBeGreaterThan(-0.3);
    const there = moved.length - 1 - [...moved].reverse().findIndex((m) => m > 0.5);
    expect(Math.min(...moved.slice(letGo, there))).toBeGreaterThan(0.3);
  });
});

it('keeps with the finger: at an even speed it is where the finger is', () => {
  const p = phone();
  const page = carry((x) => [[p.el, { x: `${x}` } as object]]);
  for (let i = 1; i <= 30; i++) (page.follow(i * 5), vi.advanceTimersByTime(FRAME));
  expect(Math.abs(p.now() - 31 * 5)).toBeLessThan(6);
});

it('never flickers where the animator’s clock is a little behind the script’s (Chromium: every touch)', () => {
  const p = phone(8);
  p.late(0);
  const page = carry((x) => [[p.el, { x: `${x}` } as object]]);
  const seen: number[] = [];
  for (let i = 1; i <= 30; i++) {
    page.follow(i * 5);
    vi.advanceTimersByTime(4);
    seen.push(p.now());
    vi.advanceTimersByTime(FRAME - 4);
    seen.push(p.now());
  }
  const moved = seen.slice(1).map((at, i) => at - seen[i]);
  expect(Math.min(...moved)).toBeGreaterThan(-0.3);
  expect(Math.max(...moved)).toBeLessThan(8);
});

it('a finger that stops has it right under it', () => {
  const p = phone();
  const page = carry((x) => [[p.el, { x: `${x}` } as object]]);
  for (let i = 1; i <= 10; i++) (page.follow(i * 8), vi.advanceTimersByTime(FRAME));
  vi.advanceTimersByTime(500);
  expect(p.now()).toBeCloseTo(80, 1);
  expect(page.at()).toBeCloseTo(80, 1);
});

it('says when it has come to rest, not if a finger took it on the way', () => {
  const done = vi.fn();
  const page = carry(() => []);
  page.rest(100, done);
  vi.advanceTimersByTime(100);
  page.follow(30);
  vi.advanceTimersByTime(2000);
  expect(done).not.toHaveBeenCalled();
  page.rest(100, done);
  vi.advanceTimersByTime(2000);
  expect(done).toHaveBeenCalledTimes(1);
  page.put(20);
  expect(page.at()).toBe(20);
});
