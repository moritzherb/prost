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

/** Long enough for the pages to count as standing still. */
const rest = () => act(() => void vi.advanceTimersByTime(200));

/** Home on its first page, and the phone scrolling the pages. */
async function home() {
  const { box, close } = await show(<PopHome />);
  const pages = box.querySelector('.sb-pages')!;
  Object.assign(pages, { clientWidth: 390 });
  const at = (type: string, x: number) => act(() => void fire(pages, type, { touches: type === 'touchend' ? [] : [{ clientX: x, clientY: 400 }] }));
  /** The phone has scrolled this far (in pages). */
  const scrolled = (n: number) => act(() => void fire(Object.assign(pages, { scrollLeft: n * 390 }), 'scroll'));
  const tapDot = (i: number) => act(() => void fire(box.querySelector('.sb-dots')!.querySelectorAll('button')[i], 'click'));
  // (It comes back on the page the last test left it on.)
  tapDot(0);
  scrolled(0);
  await rest();
  return {
    box,
    close,
    at,
    scrolled,
    /** Where the app itself sends the pages. */
    sent: vi.spyOn(pages, 'scrollTo'),
    /** The pages the phone may stop at. */
    stops: () => box.querySelectorAll('.sb-page').flatMap((p, i) => (p.style.scrollSnapAlign === 'none' ? [] : [i])),
    dot: () => box.querySelector('.sb-dots')!.querySelectorAll('button').map((b) => b.classList.contains('on')).indexOf(true),
    tapDot,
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

it('letting go decides the page at once, one further at most, and only there can the phone stop', async () => {
  const { close, at, scrolled, stops, dot } = await home();
  expect(stops()).toEqual([0, 1]);
  at('touchstart', 330);
  at('touchmove', 290);
  scrolled(0.3);
  at('touchend', 0);
  expect([dot(), stops()]).toEqual([1, [1]]);
  scrolled(1);
  await rest();
  expect([dot(), stops()]).toEqual([1, [0, 1, 2]]);
  await close();
});

it('where the phone may stop only changes once the pages move with the finger: standing still, they would jump there', async () => {
  const { close, at, scrolled, stops } = await home();
  at('touchstart', 330);
  at('touchmove', 200);
  expect(stops()).toEqual([0, 1]);
  scrolled(0.2);
  at('touchmove', 180);
  expect(stops()).toEqual([1]);
  at('touchend', 0);
  await close();
  // Let go before that: as soon as they do.
  const again = await home();
  again.at('touchstart', 330);
  again.at('touchmove', 200);
  again.at('touchend', 0);
  expect([again.dot(), again.stops()]).toEqual([1, [0, 1]]);
  again.scrolled(0.1);
  expect(again.stops()).toEqual([1]);
  await again.close();
});

it('very quick swipes: each one counts from the page the last one was still going to', async () => {
  const { close, at, scrolled, dot, sent } = await home();
  // (By the phone's own reckoning the second went from the first page too, and was lost.)
  for (const [from, to] of [[0, 0.2], [0.3, 0.45]]) {
    scrolled(from);
    at('touchstart', 330);
    at('touchmove', 290);
    scrolled(to);
    at('touchend', 0);
  }
  expect(dot()).toBe(2);
  // Should the phone stop at the page between, it is sent on.
  scrolled(1);
  await rest();
  expect(sent.mock.calls.at(-1)).toEqual([{ left: 780, behavior: 'smooth' }]);
  await close();
});

it('a page the phone lets go by is fetched back', async () => {
  const { close, at, scrolled, dot, sent } = await home();
  sent.mockClear();
  at('touchstart', 330);
  at('touchmove', 200);
  scrolled(0.3);
  at('touchend', 0);
  scrolled(0.7);
  scrolled(1.005);
  scrolled(1.3);
  scrolled(1.6);
  expect(dot()).toBe(1);
  expect(sent.mock.calls).toEqual([[{ left: 390, behavior: 'smooth' }]]);
  await close();
});

it('a swipe too quick for the phone to scroll at all still turns the page', async () => {
  const { close, at, sent } = await home();
  at('touchstart', 330);
  at('touchmove', 270);
  sent.mockClear();
  at('touchend', 0);
  // (Not at once: the phone may only just have started, and the two would pull at the pages.)
  expect(sent).not.toHaveBeenCalled();
  act(() => void vi.advanceTimersByTime(80));
  expect(sent.mock.calls).toEqual([[{ left: 390, behavior: 'smooth' }]]);
  await close();
});

it('from the very side of the screen, where the phone may not scroll, the page follows the finger too', async () => {
  const { box, close, at, scrolled, dot, sent } = await home();
  const pages = box.querySelector('.sb-pages')!;
  at('touchstart', window.innerWidth - 4);
  at('touchmove', window.innerWidth - 30);
  at('touchmove', window.innerWidth - 130);
  expect(pages.scrollLeft).toBe(100);
  expect(pages.style.scrollSnapType).toBe('none');
  at('touchend', 0);
  expect(dot()).toBe(1);
  expect(sent.mock.calls.at(-1)).toEqual([{ left: 390, behavior: 'smooth' }]);
  // The next swipe is the phone's again, also when it comes before the page is there.
  scrolled(0.7);
  at('touchstart', 330);
  at('touchmove', 290);
  expect(pages.style.scrollSnapType).toBe('none');
  scrolled(0.8);
  at('touchmove', 270);
  expect(pages.style.scrollSnapType).toBe('');
  at('touchend', 0);
  await close();
});

it('when the app takes the pages over, their own momentum stops: else they went back to its page after arriving', async () => {
  const { box, close, at, scrolled, dot } = await home();
  const pages = box.querySelector('.sb-pages')!;
  at('touchstart', 330);
  at('touchmove', 200);
  scrolled(0.3);
  at('touchend', 0);
  // Still on its way to page 1; now a swipe from the side, which the phone doesn't scroll for.
  scrolled(0.6);
  at('touchstart', 388);
  at('touchmove', 300);
  expect(pages.style.overflowX).toBe('hidden');
  at('touchend', 0);
  scrolled(1.4);
  expect([dot(), pages.style.overflowX]).toEqual([2, 'hidden']);
  scrolled(2);
  await rest();
  expect(pages.style.overflowX).toBe('');
  // With nothing running underneath, the phone may take the next swipe at any time.
  at('touchstart', 2);
  at('touchmove', 100);
  at('touchend', 0);
  expect([dot(), pages.style.overflowX]).toEqual([1, '']);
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
  await rest();
  expect([dot(), stops()]).toEqual([2, [1, 2, 3]]);
  await close();
});
