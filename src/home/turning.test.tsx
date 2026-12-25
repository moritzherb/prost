import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, show } from '../testDom';
import { iphone } from './iphone';

vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: 'ios' } }) }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
const drawn = vi.fn();
vi.mock('../components/GameArt', () => ({ hasArt: () => true, default: () => (drawn(), null) }));
Object.assign(document, { getElementById: () => ({}) });
// (The pages take an iPhone's browser by this.)
vi.stubGlobal('CSS', { supports: () => true });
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
async function home(Home = PopHome) {
  const { box, close } = await show(<Home />);
  const pages = box.querySelector('.sb-pages')!;
  Object.assign(pages, { clientWidth: 390 });
  const at = (type: string, x: number) => act(() => void fire(pages, type, { touches: type === 'touchend' ? [] : [{ clientX: x, clientY: 400 }] }));
  /** The phone takes the finger: it scrolls now. */
  const taken = () => act(() => void fire(pages, 'pointercancel'));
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
    taken,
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

it('letting go decides the page at once; until it stands, the phone may stop only at the ones beside it', async () => {
  const { close, at, taken, scrolled, stops, dot } = await home();
  const all = stops();
  expect(all.length).toBeGreaterThan(3);
  at('touchstart', 330);
  at('touchmove', 290);
  taken();
  scrolled(0.3);
  expect(stops()).toEqual(all);
  at('touchend', 0);
  // (The next swipe, on or back, is right wherever it is let go; one from page 0.9 to 1 was lost.)
  expect([dot(), stops()]).toEqual([1, [0, 2]]);
  scrolled(1);
  await rest();
  expect([dot(), stops()]).toEqual([1, all]);
  await close();
});

it('where the phone may stop never changes while the pages stand: an iPhone would jump', async () => {
  const { close, at, taken, scrolled, stops, dot } = await home();
  const all = stops();
  at('touchstart', 330);
  at('touchmove', 200);
  expect(stops()).toEqual(all);
  taken();
  at('touchmove', 180);
  expect(stops()).toEqual(all);
  // Let go before the first picture of the scrolling: with it, not sooner.
  at('touchend', 0);
  expect([dot(), stops()]).toEqual([1, all]);
  scrolled(0.1);
  expect(stops()).toEqual([0, 2]);
  await close();
});

it('in other browsers than the iPhone\'s, which look at the list again on arriving, it is the page itself', async () => {
  vi.resetModules();
  vi.stubGlobal('CSS', { supports: () => false });
  const { close, at, taken, scrolled, stops, dot } = await home((await import('./PopHome')).default);
  vi.stubGlobal('CSS', { supports: () => true });
  const all = stops();
  at('touchstart', 330);
  at('touchmove', 200);
  taken();
  at('touchmove', 190);
  expect(stops()).toEqual(all);
  scrolled(0.2);
  expect(stops()).toEqual([1]);
  at('touchend', 0);
  scrolled(1);
  await rest();
  expect([dot(), stops()]).toEqual([1, all]);
  await close();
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
  const pages = box.querySelector('.sb-pages')!;
  const all = stops();
  tapDot(2);
  // Snapping is off on the way: the phone would go to one of its stops instead.
  expect([dot(), pages.style.scrollSnapType]).toEqual([2, 'none']);
  scrolled(1);
  expect(dot()).toBe(2);
  scrolled(2);
  await rest();
  expect([dot(), stops(), pages.style.scrollSnapType]).toEqual([2, all, '']);
  await close();
});

/** Swipes on an iPhone (home/iphone.ts), one after another: [from, to, ms, pause after]. */
async function onIphone(swipes: [number, number, number, number][]) {
  const { box, close, dot } = await home();
  const phone = iphone(box.querySelector('.sb-pages')!);
  for (const [a, b, ms, pause] of swipes) {
    phone.swipe(a, b, ms);
    phone.pass(pause);
  }
  phone.pass(1500);
  const is = { dot: dot(), at: phone.at(), sent: phone.sent.length, jumped: phone.jump() > 0.5 };
  phone.off();
  await close();
  return is;
}
const ON = [300, 170] as const;
const BACK = [190, 325] as const;

it('on an iPhone: a page that has arrived stays', async () => {
  expect(await onIphone([[...ON, 80, 0]])).toEqual({ dot: 1, at: 1, sent: 0, jumped: false });
  expect(await onIphone([[...ON, 80, 900], [...ON, 80, 900], [...BACK, 80, 900]])).toEqual({ dot: 1, at: 1, sent: 0, jumped: false });
});

it('on an iPhone: a page that has just arrived stays, whatever is drawn anew then', async () => {
  const { box, close } = await home();
  const phone = iphone(box.querySelector('.sb-pages')!);
  phone.swipe(...ON, 80);
  while (phone.at() !== 1) phone.pass(8);
  phone.pass(16);
  phone.redraw();
  expect(phone.at()).toBe(1);
  phone.off();
  await close();
});

it('on an iPhone: through the pages as fast as a thumb can, and back again', async () => {
  for (const pause of [60, 100, 130, 180, 250, 400])
    expect([pause, await onIphone([[...ON, 72, pause], [...ON, 80, pause], [...ON, 72, pause], [...BACK, 72, pause], [...BACK, 80, pause]])]).toEqual([pause, { dot: 1, at: 1, sent: 0, jumped: false }]);
});

it('on an iPhone: a slow swipe turns from a quarter of the way, and goes back before', async () => {
  expect(await onIphone([[320, 180, 500, 0]])).toMatchObject({ dot: 1, at: 1, jumped: false });
  expect(await onIphone([[320, 250, 500, 0]])).toMatchObject({ dot: 0, at: 0, jumped: false });
});

it('on an iPhone: a finger gone before the phone takes it turns the page too', async () => {
  expect(await onIphone([[...ON, 48, 100], [...ON, 48, 0]])).toEqual({ dot: 2, at: 2, sent: 2, jumped: false });
});
