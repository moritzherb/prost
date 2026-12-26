import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeNode } from '../testDom';
import { EASE, glide } from './tween';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => (vi.useRealTimers(), vi.restoreAllMocks()));

/** An element whose animation stands at `at` ms; what it was asked for lands in `asked`. */
function part(at = 0) {
  const el = new FakeNode(1, 'DIV');
  const run = { currentTime: at, cancel: vi.fn(), onfinish: null as (() => void) | null };
  const animate = vi.fn(() => run);
  Object.assign(el, { animate });
  return { el: el as unknown as HTMLElement, run, animate };
}

it('hands the whole way to the phone’s animator, and says when it is over', () => {
  const a = part();
  const b = part();
  const done = vi.fn();
  glide([[a.el, { opacity: 0 }, { opacity: 1 }], [b.el, { transform: 'translateY(9px)' }, { transform: 'none' }]], 200, EASE, done);
  expect(a.animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)' });
  expect(b.animate).toHaveBeenCalledTimes(1);
  a.run.onfinish!();
  // The timer in case the frames stop doesn't say it a second time.
  vi.advanceTimersByTime(2000);
  expect(done).toHaveBeenCalledTimes(1);
});

it('ends also when the frames stop (the app in the background)', () => {
  const done = vi.fn();
  glide([[part().el, { opacity: 0 }, { opacity: 1 }]], 200, EASE, done);
  vi.advanceTimersByTime(2000);
  expect(done).toHaveBeenCalledTimes(1);
});

it('stopped on the way it says how far it got, along its curve, and never ends', () => {
  const a = part(100);
  const done = vi.fn();
  const stop = glide([[a.el, { opacity: 0 }, { opacity: 1 }]], 200, EASE, done);
  // CSS `ease` is at 80% after half its time.
  expect(stop()).toBeCloseTo(0.802, 2);
  expect(a.run.cancel).toHaveBeenCalled();
  a.run.onfinish?.();
  vi.advanceTimersByTime(2000);
  expect(done).not.toHaveBeenCalled();
});
