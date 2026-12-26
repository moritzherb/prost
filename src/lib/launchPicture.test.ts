import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode } from '../testDom';

vi.mock('./router', () => ({ holdScreen: () => () => {} }));
vi.mock('./fx', () => ({ sfx: { open() {} } }));
const { launch } = await import('./launch');

/** Every animation started on the splash's picture: which drawing, and its steps. */
let steps: { node: FakeNode; frames: Keyframe[] }[] = [];
const plain = FakeNode.prototype.animate;
const box = FakeNode.prototype.getBoundingClientRect;

beforeEach(() => {
  vi.useFakeTimers();
  steps = [];
  FakeNode.prototype.animate = function (this: FakeNode, frames?: Keyframe[]) {
    if (this.className.includes('launch-emoji')) steps.push({ node: this, frames: frames ?? [] });
    return plain.call(this);
  } as typeof plain;
});
afterEach(() => {
  FakeNode.prototype.animate = plain;
  FakeNode.prototype.getBoundingClientRect = box;
  document.body.querySelectorAll('.launch-veil').forEach((v) => v.remove());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Opens a game whose picture on the home screen is this wide; the splash's is 120. */
function openFrom(width: number, tilted = false) {
  const doc = document as unknown as { createElementNS: (ns: string, name: string) => FakeNode };
  const art = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  art.className = 'game-art';
  const make = (cls: string, inside: FakeNode) => {
    const el = (document as unknown as { createElement: (n: string) => FakeNode }).createElement('span');
    el.className = cls;
    el.append(inside);
    return el;
  };
  const icon = tilted ? make('widget w-last', make('w-pop', art)) : make('app-icon', art);
  FakeNode.prototype.getBoundingClientRect = function (this: FakeNode) {
    const w = this === art ? width : 120;
    return { left: 0, top: 0, right: w, bottom: w, width: w, height: w, x: 0, y: 0 };
  };
  launch(icon as unknown as Element, { id: 'kings-cup', color: '#8a6fc8', emoji: '👑' }, () => {});
  return document.querySelectorAll('.launch-emoji').length;
}
const opacity = () => steps.filter((s) => s.frames.some((f) => 'opacity' in f));

describe('the splash picture as it leaves the home screen', () => {
  it('off an app: a small drawing first, the big one from half its size on', () => {
    expect(openFrom(40)).toBe(2);
    expect(opacity()).toHaveLength(2);
  });

  // "Last played" shows the picture bigger than that: the change-over fell on the very first moment, three
  // steps at one time, which an iPhone sorts wrongly: the picture faded in over the whole way.
  it('off "Last played": the one drawing, solid all the way', () => {
    expect(openFrom(78)).toBe(1);
    expect(opacity()).toEqual([]);
  });

  it('off "Last played", where it stands tilted: it starts tilted as it is, as big as it is', () => {
    const turn = Math.PI / 15; // 12 degrees
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '', fontSize: '110px', transform: 'matrix(a tilt)' }));
    vi.stubGlobal('DOMMatrix', class { a = Math.cos(turn); b = Math.sin(turn); });
    // A tilted square's box is wider than the square.
    openFrom(66 * (Math.cos(turn) + Math.sin(turn)), true);
    const [first, last] = [steps[0].frames[0].transform as string, steps[0].frames.at(-1)!.transform as string];
    expect(first).toContain(`rotate(${turn}rad)`);
    expect(last).toContain('rotate(0rad)');
    const depth = Number(/perspective\((.+?)px\)/.exec(first)![1]);
    const z = Number(/translateZ\((.+?)px\)/.exec(first)![1]);
    expect(depth / (depth - z)).toBeCloseTo(66 / 120, 3);
  });
});
