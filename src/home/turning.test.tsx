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

it('turning a page draws no app again: the page settles at once when the finger lets go', async () => {
  const { box, close } = await show(<PopHome />);
  const pages = box.querySelector('.sb-pages')!;
  Object.assign(pages, { clientWidth: 390 });
  const at = (type: string, x: number) => act(() => void fire(pages, type, { touches: type === 'touchend' ? [] : [{ clientX: x, clientY: 400 }] }));
  expect(drawn).toHaveBeenCalled();
  at('touchstart', 330);
  drawn.mockClear();
  at('touchmove', 300);
  at('touchmove', 100);
  at('touchend', 0);
  expect(box.querySelector('.sb-strip')!.style.transform).toBe('translate3d(-100%, 0, 0)');
  expect(box.querySelector('.sb-dots')!.querySelectorAll('button').map((b) => b.classList.contains('on')).indexOf(true)).toBe(1);
  expect(drawn).not.toHaveBeenCalled();
  await close();
});
