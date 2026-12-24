import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { type FakeNode, show } from '../testDom';

const m = vi.hoisted(() => ({ phone: 'ios' as 'ios' | 'android' }));
vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: m.phone } }) }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
Object.assign(document, { getElementById: () => ({}) });
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '', opacity: '1', transform: 'none', rowGap: '14px', paddingTop: '4px', paddingBottom: '54px' }));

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

beforeEach(() => {
  vi.useFakeTimers();
  watched.clear();
});

/** The browser gives the first grid its height: rows of 81 px icons, `pitch` apart, on a page of `page` px. */
function lay(box: FakeNode, height: number, pitch = 0, page = 0) {
  const grid = box.querySelector('.os-grid')!;
  grid.querySelectorAll('.app').forEach((a, i) => Object.assign(a, { offsetHeight: 81, offsetTop: Math.floor(i / 4) * pitch }));
  grid.clientHeight = height;
  box.querySelectorAll('.sb-page').forEach((p) => (p.clientHeight = page));
  // The window keeps its size: an iPhone tells the page its edges a moment after the start, without a resize.
  act(() => [...(watched.get(grid) ?? [])].forEach((fn) => fn()));
}
const onPage = (box: FakeNode, n: number) => box.querySelectorAll('.sb-page')[n].querySelectorAll('.app').length;

it('iPhone: the pages after the first follow when the first one changes its height, without the window changing', async () => {
  m.phone = 'ios';
  const { box, close } = await show(<PopHome />);
  // Before the edges are known the page is 96 px too high …
  lay(box, 520, 126, 785);
  expect(onPage(box, 1)).toBe(28);
  // … and then as high as it stays: a row less, and closer.
  lay(box, 440, 112, 689);
  expect(onPage(box, 1)).toBe(24);
  expect(box.querySelector('.os-home')!.style['--sb-row-gap']).toBe('27px');
  await close();
});

it('Android: a row less on the home screen when its grid gets lower, without the window changing', async () => {
  m.phone = 'android';
  const { box, close } = await show(<PopHome />);
  const shown = () => box.querySelector('.os-grid')!.querySelectorAll('.app').length;
  lay(box, 400);
  expect(shown()).toBe(16);
  lay(box, 300);
  expect(shown()).toBe(12);
  await close();
});
