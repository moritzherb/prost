import { act, useRef, useState, type RefObject } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { show } from '../testDom';
import { useHomeEdit } from './useHomeEdit';

/* Moving an app on the home screen: a page of four columns, apps 60 × 76 px, 95 px apart, as on an iPhone. */

const W = 60;
const H = 76;
const PITCH = 95;
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });
const placeOf = (i: number) => ({ x: 20 + (i % 4) * PITCH, y: 100 + Math.floor(i / 4) * PITCH });

let order: string[];
let hook: ReturnType<typeof useHomeEdit>;

function Home({ ids }: { ids: string[] }) {
  const [now, setNow] = useState(ids);
  order = now;
  const stub = (more: object) => ({ classList: { add() {}, remove() {} }, style: {}, animate: () => ({}), getAnimations: () => [], remove() {}, removeAttribute() {}, setAttribute() {}, ...more });
  const app = (id: string) =>
    stub({
      dataset: { id },
      cloneNode: () => stub({}),
      getBoundingClientRect: () => {
        const { x, y } = placeOf(order.indexOf(id));
        return rect(x, y, W, H);
      },
    });
  const apps = useRef(new Map(ids.map((id) => [id, app(id)]))).current;
  const all = () => order.map((id) => apps.get(id)!);
  const grid = { getBoundingClientRect: () => rect(0, 90, 402, 600), querySelectorAll: all };
  const root = useRef({
    ...stub({}),
    querySelectorAll: (sel: string) => (sel.includes('.app') ? all() : [grid]),
    querySelector: (sel: string) => apps.get(/data-id="(.*?)"/.exec(sel)?.[1] ?? ''),
    append() {},
    addEventListener() {},
    removeEventListener() {},
  });
  hook = useHomeEdit(root as unknown as RefObject<HTMLElement>, now, setNow);
  return null;
}

const at = (x: number, y: number, id?: string) => ({ clientX: x, clientY: y, button: 0, pointerType: 'touch', target: { closest: () => (id ? { dataset: { id }, getBoundingClientRect: () => rect(placeOf(order.indexOf(id)).x, placeOf(order.indexOf(id)).y, W, H), cloneNode: () => ({ classList: { remove() {}, add() {} }, style: {}, removeAttribute() {}, setAttribute() {}, animate: () => ({}), remove() {} }), classList: { add() {}, remove() {} } } : null) } }) as never;
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

/** Holds `id` (the finger `dx`, `dy` off the app's middle) and brings it over place `to`. */
function drag(id: string, to: { x: number; y: number }, dx = 0, dy = 0) {
  const from = placeOf(order.indexOf(id));
  const x = from.x + W / 2 + dx;
  const y = from.y + H / 2 + dy;
  act(() => hook.handlers.onPointerDown(at(x, y, id)));
  wait(500);
  for (let k = 1; k <= 8; k++) {
    act(() => hook.handlers.onPointerMove(at(x + ((to.x - from.x) * k) / 8, y + ((to.y - from.y) * k) / 8)));
    wait(16);
  }
}
const drop = () => act(() => hook.handlers.onPointerUp(at(0, 0)));

const ids = Array.from({ length: 24 }, (_, i) => `g${i}`);
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('innerWidth', 402);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('moving an app on the home screen', () => {
  it('the others make room for the app on screen, wherever on it the finger is, and it stays there', async () => {
    const ui = await show(<Home ids={ids} />);
    // Held at its corner: the app covers g14, the finger is in the gap between four apps.
    drag('g23', placeOf(14), -28, -36);
    wait(400);
    expect(order.indexOf('g23')).toBe(14);
    // Resting over the room made for it is no "empty spot": it went to the page's end again.
    act(() => hook.handlers.onPointerMove(at(208, 380)));
    wait(3000);
    expect(order.indexOf('g23')).toBe(14);
    drop();
    expect(order.indexOf('g23')).toBe(14);
    expect(order.filter((id) => id !== 'g23')).toEqual(ids.slice(0, 23));
    await ui.close();
  });

  it('let go at once, it goes where it was let go, not back', async () => {
    const ui = await show(<Home ids={ids} />);
    drag('g23', placeOf(5));
    drop();
    expect(order.indexOf('g23')).toBe(5);
    await ui.close();
  });

  it('past the last app it goes to the end; over the dock it stays where it was', async () => {
    const ui = await show(<Home ids={ids.slice(0, 18)} />);
    drag('g2', placeOf(19));
    drop();
    expect(order.at(-1)).toBe('g2');
    drag('g4', { x: 115, y: 760 });
    drop();
    expect(order.indexOf('g4')).toBe(3);
    await ui.close();
  });
});
