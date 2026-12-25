import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, show } from '../testDom';

vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: 'ios' } }) }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
Object.assign(document, { getElementById: () => ({}) });
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '', opacity: '1', transform: 'none', backgroundColor: 'rgb(0, 0, 0)', backgroundImage: 'none', rowGap: '14px', paddingBottom: '54px' }));
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
const { default: PopHome } = await import('./PopHome');

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** A finger on the App Library's folders, pulled down by `by` px. */
async function pull(by: number) {
  const { box, close } = await show(<PopHome />);
  const at = (s: string) => box.querySelector(s)!;
  const folders = at('.sb-folders');
  const move = (type: string, y: number) => act(() => void fire(folders, type, { touches: [{ clientX: 100, clientY: y }] }));
  move('touchstart', 200);
  move('touchmove', 215);
  move('touchmove', 200 + by);
  return { box, close, at, letGo: () => act(() => void fire(folders, 'touchend', { touches: [] })) };
}

it('App Library: pulling down brings its search bar down with the finger, the page stays', async () => {
  const { at, close } = await pull(60);
  expect(at('.sb-library').style.transform ?? '').toBe('');
  expect(at('.sb-lib-search').style.transform).toMatch(/^translateY\(2\d(\.\d+)?px\)$/);
  // The folders make room for the search as it comes.
  expect(Number(at('.sb-lib-scroll').style.opacity)).toBeLessThan(0.3);
  await close();
});

it('App Library: let go far enough down, the search opens with its bar where this one was', async () => {
  const { at, box, letGo, close } = await pull(100);
  const from = /translateY\((.+)px\)/.exec(at('.sb-lib-search').style.transform as string)![1];
  letGo();
  expect(box.querySelector('.lib-search')!.style['--pulled'] as string).toBe(`${from}px`);
  // Closed again, the folders are back.
  expect(at('.sb-lib-scroll').style.opacity).toBe('1');
  await close();
});

it('App Library: let go too early, the bar and the folders go back', async () => {
  const { at, box, letGo, close } = await pull(30);
  letGo();
  expect(box.querySelector('.lib-search')).toBeNull();
  expect([at('.sb-lib-search').style.transform ?? '', at('.sb-lib-scroll').style.opacity ?? '']).toEqual(['translateY(0px)', '1']);
  await close();
});
