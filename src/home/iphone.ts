import { act } from 'react';
import { vi } from 'vitest';
import { fire, type FakeNode } from '../testDom';

/**
 * An iPhone's finger and its scrolling of the home pages, for tests under fake timers. After the
 * owner's swipes recorded on one (2026-12-25) and, for the list of stops, WebKit 2.52 itself:
 * - It takes the finger (`pointercancel`) some 60 ms after it came down, and scrolls from there. One
 *   gone before is never taken.
 * - Let go, it runs on to the next stop that way. What the app changed last hasn't reached it yet.
 * - It remembers a stop by its number in the list. When the list changes while the pages stand, it
 *   goes to the stop with that number now, as it does when anything is drawn anew there. Snapping
 *   off and on again, it takes the nearest.
 * - Sent somewhere by the app while snapping is on, it goes to the nearest stop instead.
 */
export function iphone(pages: FakeNode) {
  const W = 390;
  const TAKES = 60;
  const HEARD = 15; // From the finger to the app.
  const TOLD = 30; // From the app to the phone.
  type List = { on: boolean; stops: number[] };
  const last = pages.children.length - 1;
  let x = (pages.scrollLeft as number) / W;
  let number: number | null = null;
  let known = '';
  let phone: List = { on: true, stops: [] };
  /** Moving by itself: where at this time, and whether that's the end. */
  let run: ((ms: number) => [number, boolean]) | null = null;
  let since = 0;
  /** The finger, or the way on after it: the app changing the list moves nothing then. */
  let users = false;
  const sent: number[] = [];
  let jump = 0;

  const nearest = (stops: number[], at: number) => stops.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
  const read = (): List => ({ on: pages.style.scrollSnapType !== 'none' && pages.style.overflowX !== 'hidden', stops: pages.children.flatMap((p, i) => (p.style.scrollSnapAlign === 'none' ? [] : [i])) });
  const show = (to: number) => {
    jump = Math.max(jump, Math.abs(to - x));
    x = to;
    pages.scrollLeft = x * W;
    act(() => void fire(pages, 'scroll'));
  };
  const layout = () => {
    const now = read();
    if (JSON.stringify(now) === known) return;
    known = JSON.stringify(now);
    setTimeout(() => (phone = now), TOLD);
    if (!now.on) return void (number = null);
    if (number === null || number >= now.stops.length) number = now.stops.indexOf(nearest(now.stops, x));
    if (!users && !run && now.stops[number] !== x) show(now.stops[number]);
  };
  const start = (how: NonNullable<typeof run>) => {
    run = how;
    since = Date.now();
  };
  layout();
  vi.advanceTimersByTime(TOLD);
  const frames = setInterval(() => {
    layout();
    if (!run) return;
    const [to, over] = run(Date.now() - since);
    if (over) {
      run = null;
      users = false;
    }
    if (to !== x) show(to);
  }, 16);
  Object.defineProperty(pages, 'offsetWidth', { configurable: true, get: () => (layout(), W) });
  pages.scrollTo = ({ left = 0, behavior }: ScrollToOptions = {}) => {
    const now = read();
    layout();
    const to = now.on ? nearest(now.stops, left / W) : left / W;
    const from = x;
    sent.push(to);
    users = false;
    start(behavior === 'smooth' ? (ms) => (ms >= 300 ? [to, true] : [from + ((to - from) * (1 - Math.cos((ms / 300) * Math.PI))) / 2, false]) : () => [to, true]);
  };

  const heard = (type: string, at: number) => setTimeout(() => act(() => void fire(pages, type, { touches: type === 'touchend' ? [] : [{ clientX: at, clientY: 400 }], changedTouches: [{ clientX: at, clientY: 400 }] })), HEARD);
  const pass = (ms: number) => vi.advanceTimersByTime(ms);
  return {
    /** A finger from `a` to `b` (px) in `ms`. */
    swipe(a: number, b: number, ms: number) {
      run = null;
      users = false;
      heard('touchstart', a);
      let hold: { at: number; x: number } | null = null;
      const trail = [a];
      for (let t = 8; t <= ms; t += 8) {
        pass(8);
        const at = a + ((b - a) * t) / ms;
        trail.push(at);
        if (hold) show(Math.max(0, Math.min(last, hold.x - (at - hold.at) / W)));
        else if (t >= TAKES && Math.abs(at - a) > 10) {
          hold = { at, x };
          users = true;
          heard('pointercancel', at);
        }
        heard('touchmove', at);
      }
      heard('touchend', b);
      if (!hold) return;
      const way = Math.sign(trail[Math.max(0, trail.length - 5)] - b);
      const { on, stops } = phone;
      const ahead = stops.filter((s) => (s - x) * way > 0.001);
      const to = !on ? Math.max(0, Math.min(last, x + way * 0.3)) : way && ahead.length ? nearest(ahead, x) : nearest(stops, x);
      number = on ? stops.indexOf(to) : null;
      const from = x;
      start((t) => (Math.abs(to - from) * Math.exp(-t / 110) < 0.001 ? [to, true] : [to + (from - to) * Math.exp(-t / 110), false]));
    },
    pass,
    /** Something on a page is drawn anew. */
    redraw() {
      layout();
      const { on, stops } = read();
      if (on && !run && number !== null && stops[number] !== x) show(stops[number] ?? nearest(stops, x));
    },
    at: () => x,
    /** Where the app itself has sent the pages. */
    sent,
    /** The biggest step from one picture to the next (pages). */
    jump: () => jump,
    off: () => clearInterval(frames),
  };
}
