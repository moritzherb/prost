import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, show } from '../testDom';

vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: 'ios' } }) }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
const drawn = vi.fn();
vi.mock('../components/GameArt', () => ({ hasArt: () => true, default: () => (drawn(), null) }));
Object.assign(document, { getElementById: () => ({}) });
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
const { default: PopHome } = await import('./PopHome');

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('home comes back with the page that shows; the others are drawn once it has settled', async () => {
  const { box, close } = await show(<PopHome />);
  const apps = () => box.querySelectorAll('.app').length;
  const pages = () => box.querySelectorAll('.sb-page').length;
  const at = [apps(), pages()];
  expect(box.querySelectorAll('.sb-page')[0].querySelectorAll('.app').length).toBeGreaterThan(0);
  expect(box.querySelectorAll('.sb-library')[0].querySelectorAll('.app').length).toBe(0);
  await act(() => void vi.advanceTimersByTime(800));
  expect(box.querySelectorAll('.sb-library')[0].querySelectorAll('.app').length).toBeGreaterThan(8);
  // Every page has its place from the start: the dots and the way to it don't change.
  expect([apps() > at[0], pages()]).toEqual([true, at[1]]);
  await close();
});

it('a finger on home before that brings the other pages at once', async () => {
  const { box, close } = await show(<PopHome />);
  await act(() => void fire(box.querySelector('.sb-pages')!, 'touchstart', { touches: [{ clientX: 330, clientY: 400 }] }));
  expect(box.querySelectorAll('.sb-library')[0].querySelectorAll('.app').length).toBeGreaterThan(8);
  await close();
});

/** Home on its first page, and the phone scrolling the pages. */
async function home() {
  const { box, close } = await show(<PopHome />);
  const pages = box.querySelector('.sb-pages')!;
  Object.assign(pages, { clientWidth: 390 });
  const at = (type: string, x: number) => act(() => void fire(pages, type, { touches: type === 'touchend' ? [] : [{ clientX: x, clientY: 400 }] }));
  /** The phone has scrolled this far (in pages). */
  const scrolled = (n: number) => act(() => void fire(Object.assign(pages, { scrollLeft: n * 390 }), 'scroll'));
  // (It comes back on the page the last test left it on.)
  scrolled(0);
  return {
    box,
    close,
    at,
    scrolled,
    /** The pages the phone may stop at. */
    stops: () => box.querySelectorAll('.sb-page').flatMap((p, i) => (p.style.scrollSnapAlign === 'none' ? [] : [i])),
    dot: () => box.querySelector('.sb-dots')!.querySelectorAll('button').map((b) => b.classList.contains('on')).indexOf(true),
    tapDot: (i: number) => act(() => void fire(box.querySelector('.sb-dots')!.querySelectorAll('button')[i], 'click')),
  };
}

it('turning a page draws no app again', async () => {
  const { close, at, scrolled, dot } = await home();
  expect(drawn).toHaveBeenCalled();
  at('touchstart', 330);
  drawn.mockClear();
  at('touchmove', 300);
  at('touchmove', 100);
  scrolled(0.6);
  at('touchend', 0);
  scrolled(1);
  expect(dot()).toBe(1);
  expect(drawn).not.toHaveBeenCalled();
  await close();
});

it('a swipe can only end on the page beside: from the first one the third is out of reach', async () => {
  const { close, at, scrolled, stops, dot } = await home();
  expect(stops()).toEqual([0, 1]);
  // As long as the finger is down, also when the phone has scrolled past the middle.
  at('touchstart', 330);
  at('touchmove', 290);
  scrolled(0.9);
  expect(stops()).toEqual([0, 1]);
  at('touchend', 0);
  scrolled(1);
  expect([dot(), stops()]).toEqual([1, [0, 1, 2]]);
  await close();
});

it('a second quick swipe, before the first page has settled, turns to the next one', async () => {
  const { close, at, scrolled, stops, dot } = await home();
  at('touchstart', 330);
  at('touchmove', 290);
  scrolled(0.3);
  at('touchend', 0);
  scrolled(0.8);
  at('touchstart', 330);
  expect(stops()).toEqual([0, 1, 2]);
  at('touchmove', 290);
  scrolled(1.2);
  expect(dot()).toBe(1);
  at('touchend', 0);
  scrolled(2);
  expect([dot(), stops()]).toEqual([2, [1, 2, 3]]);
  await close();
});

it('a dot turns to any page, past the ones between', async () => {
  const { box, close, scrolled, stops, dot, tapDot } = await home();
  tapDot(2);
  // On the way every page may be stopped at: the phone would stop at the nearest one otherwise.
  expect([dot(), stops().length]).toEqual([2, box.querySelectorAll('.sb-page').length]);
  scrolled(1);
  expect(dot()).toBe(2);
  scrolled(2);
  expect([dot(), stops()]).toEqual([2, [1, 2, 3]]);
  await close();
});
