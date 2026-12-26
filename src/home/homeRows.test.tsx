import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { type FakeNode, show } from '../testDom';

const m = vi.hoisted(() => ({ phone: 'ios' as 'ios' | 'android' }));
vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: m.phone } }) }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
Object.assign(document, { getElementById: () => ({}) });
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '', opacity: '1', transform: 'none', rowGap: '14px', paddingBottom: '54px' }));

/** What is watched, and who wants to know when its size changes. */
const watched = new Map<FakeNode, Set<() => void>>();
vi.stubGlobal(
  'ResizeObserver',
  class {
    seen: FakeNode[] = [];
    constructor(private fn: () => void) {}
    observe(el: FakeNode) {
      this.seen.push(el);
      watched.set(el, (watched.get(el) ?? new Set()).add(this.fn));
    }
    disconnect() {
      this.seen.forEach((el) => watched.get(el)?.delete(this.fn));
    }
  },
);
const { default: PopHome } = await import('./PopHome');
const { GAMES } = await import('../games/registry');

beforeEach(() => {
  vi.useFakeTimers();
  watched.clear();
});

/** The browser lays the home screen out: apps 81 px high, a first grid of `height` px, pages of `page` px. */
function lay(box: FakeNode, height: number, page = 0) {
  const grid = box.querySelector('.os-grid')!;
  grid.querySelectorAll('.app').forEach((a) => Object.assign(a, { offsetHeight: 81 }));
  grid.clientHeight = height;
  box.querySelectorAll('.sb-page').forEach((p) => (p.clientHeight = page));
  // The window keeps its size: an iPhone tells the page its edges a moment after the start, without a resize.
  act(() => [...watched.values()].forEach((fns) => fns.forEach((fn) => fn())));
}
const all = GAMES.length;
const onPage = (box: FakeNode, n: number) => box.querySelectorAll('.sb-page')[n].querySelectorAll('.app').length;

it('iPhone: a bigger phone has more rows on every page, a smaller one fewer; the widgets take two of them', async () => {
  m.phone = 'ios';
  const { box, close, wait } = await show(<PopHome />);
  // (The other pages come once home has settled.)
  await wait(800);
  for (const [page, first, next] of [
    [770, 20, Math.min(28, all - 20)], // a Pro Max: seven rows, room for all games on two pages
    [689, 16, 24], // a Pro: six
    [550, 12, 20], // an SE: five
  ]) {
    lay(box, 400, page);
    expect([onPage(box, 0), onPage(box, 1)]).toEqual([first, next]);
  }
  await close();
});

it('iPhone: every page has the same rows, which follow when the page changes its height without the window', async () => {
  m.phone = 'ios';
  const { box, close } = await show(<PopHome />);
  // Before the edges are known the page is 96 px too high …
  lay(box, 520, 785);
  expect(onPage(box, 0)).toBe(20);
  // … and then as high as it stays: a row less.
  lay(box, 440, 689);
  expect(onPage(box, 0)).toBe(16);
  const home = box.querySelector('.os-home')!;
  expect([home.style['--sb-row-gap'], home.style['--sb-cell']]).toEqual(['27px', '81px']);
  await close();
});

it('iPhone: back on the home screen the rows are right from the first frame on', async () => {
  m.phone = 'ios';
  const before = await show(<PopHome />);
  lay(before.box, 400, 770);
  await before.close();
  // What the first render has, before anything is measured.
  const { renderToStaticMarkup } = await import('react-dom/server');
  const [firstPage] = renderToStaticMarkup(<PopHome />).split('sb-more');
  expect(firstPage.match(/data-id="(?!w:)/g)).toHaveLength(20);
});

it('iPhone: the widgets have names below them, as the apps do', async () => {
  m.phone = 'ios';
  const { box, close } = await show(<PopHome />);
  // Nothing was played yet: the second one is the shuffle.
  expect(box.querySelectorAll('.os-widget').map((w) => w.querySelector('.app-label')!.textContent)).toEqual(['Crew', 'Shuffle']);
  await close();
});

it('Android: as many rows as the phone has room for, also when its grid changes without the window', async () => {
  m.phone = 'android';
  const { box, close } = await show(<PopHome />);
  const shown = () => box.querySelector('.os-grid')!.querySelectorAll('.app').length;
  for (const [height, apps] of [
    [600, 24],
    [520, 20],
    [420, 16],
    [320, 12],
  ]) {
    lay(box, height);
    expect(shown()).toBe(apps);
  }
  await close();
});
