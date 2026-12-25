import { FakeNode } from '../testDom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playIntro } from './intro';
import { launch } from './launch';

/*
 * Opening a game and going back home, measured on the owner's screen recordings of build 9: what
 * made them stutter was in what they asked of the phone, and that shows here without one.
 */

type Frame = Record<string, unknown>;
interface Played {
  el: FakeNode;
  frames: Frame[];
  ms: number;
  delay: number;
  paused: boolean;
}
let played: Played[] = [];
const rects = new Map<FakeNode, [number, number, number, number]>();
const size = (css: unknown) => 1000 / (1000 - Number(/translateZ\((.+?)px\)/.exec(String(css))?.[1] ?? 0));
const props = (p: Played) => [...new Set(p.frames.flatMap((f) => Object.keys(f)))].filter((k) => k !== 'offset');

beforeEach(() => {
  vi.useFakeTimers();
  played = [];
  rects.clear();
  document.body.textContent = '';
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '', transform: 'none', filter: 'drop-shadow(0 14px 10px #000)', fontSize: '120px', width: '138px', borderTopRightRadius: '20px' }));
  vi.stubGlobal('DOMMatrix', class { a = 1; b = 0; m44 = 1; });
  vi.spyOn(FakeNode.prototype, 'getBoundingClientRect').mockImplementation(function (this: FakeNode) {
    const [left, top, width, height] = rects.get(this) ?? [130, 340, 138, 138];
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top };
  });
  vi.spyOn(FakeNode.prototype, 'animate').mockImplementation(function (this: FakeNode, ...args: unknown[]) {
    const [frames, opts] = args as [Frame[], { duration: number; delay?: number }];
    const p: Played = { el: this, frames, ms: opts.duration, delay: opts.delay ?? 0, paused: false };
    played.push(p);
    return { cancel() {}, pause: () => void (p.paused = true), play: () => void (p.paused = false), finished: Promise.resolve(), currentTime: 0 } as never;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const add = (to: unknown, cls: string, tag = 'div', at?: [number, number, number, number]) => {
  const n = document.createElement(tag) as unknown as FakeNode;
  n.className = cls;
  (to as FakeNode).appendChild(n);
  if (at) rects.set(n, at);
  return n;
};

describe('opening a game', () => {
  const open = async () => {
    const icon = add(document.body, 'app-icon', 'span', [300, 200, 60, 60]);
    add(icon, 'game-art', 'svg', [310, 210, 40, 40]);
    const hero = add(document.body, 'detail-hero', 'section', [16, 120, 370, 240]);
    const target = add(hero, 'detail-emoji', 'span', [280, 110, 138, 138]);
    add(target, 'game-art', 'svg', [280, 110, 138, 138]);
    launch(icon as never, { id: 'x', color: '#c30', emoji: 'x' }, () => {});
    await vi.advanceTimersByTimeAsync(1100);
    return played.filter((p) => p.el.className.includes('launch-emoji'));
  };

  it('moves the picture by its transform alone: anything else took the flight off the compositor, every second frame was missing', async () => {
    await open();
    expect(played.flatMap(props).filter((k) => k !== 'transform' && k !== 'opacity')).toEqual([]);
    // The flight on to the page really came.
    expect(played.some((p) => p.frames.some((f) => /rotate/.test(String(f.transform))))).toBe(true);
  });

  it('goes to the middle and on from there: once arrived it never changes size (no breathing)', async () => {
    const big = (await open()).filter((p) => p.el.style['--part'] !== '0.5');
    const glide = big.find((p) => /perspective/.test(String(p.frames[0].transform)))!;
    const sizes = glide.frames.map((f) => size(f.transform));
    expect(Math.max(...sizes)).toBeCloseTo(1, 5);
    expect(sizes[sizes.length - 1]).toBeCloseTo(1, 5);
    const flight = big.find((p) => /rotate/.test(String(p.frames[p.frames.length - 1].transform)))!;
    expect(String(flight.frames[flight.frames.length - 1].transform)).toContain('scale(1)');
  });

  it('never shows a drawing shrunk to less than half: an iPhone leaves its edges in stairs', async () => {
    const all = await open();
    const glides = all.filter((p) => /perspective/.test(String(p.frames[0].transform)));
    const seen = (p: Played, x: number) => {
      const o = all.find((q) => q.el === p.el && 'opacity' in q.frames[0]);
      if (!o) return 1;
      const at = Number(o.frames[1].offset);
      return Number(o.frames[x < at ? 0 : 3].opacity);
    };
    for (let i = 0; i <= 24; i++) {
      const shown = glides.filter((p) => seen(p, i / 24) > 0);
      expect(shown.length).toBeGreaterThan(0);
      // The one on top is the last on the page.
      expect(size(shown[shown.length - 1].frames[i].transform)).toBeGreaterThan(0.5 - 0.04);
    }
  });
});

describe('back on the home screen', () => {
  const home = () => {
    const root = add(document.body, 'os-home', 'main', [0, 0, 402, 874]);
    const pages = add(root, 'sb-pages', 'div', [0, 60, 402, 700]);
    const here = add(pages, 'app', 'button', [20, 100, 70, 90]);
    const next = add(pages, 'app', 'button', [422, 100, 70, 90]);
    // The two selectors the zoom asks for (the fake page knows only simple ones).
    root.querySelectorAll = (sel: string) => (sel.includes('.app') ? [here, next] : [pages]);
    root.querySelector = (() => null) as never;
    return { pages, here, next };
  };

  it('waits on its first frame until the phone has drawn it, then everything sets off at once', async () => {
    home();
    playIntro();
    expect(played.length).toBeGreaterThan(1);
    expect(played.every((p) => p.paused)).toBe(true);
    await vi.advanceTimersByTimeAsync(17);
    expect(played.every((p) => p.paused)).toBe(true);
    await vi.advanceTimersByTimeAsync(17);
    expect(played.some((p) => p.paused)).toBe(false);
  });

  it('asks for no bigger drawing than the one that stays, moves only what shows, and ends in one frame', () => {
    const { next } = home();
    playIntro();
    for (const p of played) {
      expect(props(p)).toEqual(['transform']);
      expect(p.frames.map((f) => f.transform).join()).not.toMatch(/scale\(/);
    }
    expect(played.some((p) => p.el === next)).toBe(false);
    expect(new Set(played.map((p) => Math.round(p.delay + p.ms))).size).toBe(1);
  });
});
