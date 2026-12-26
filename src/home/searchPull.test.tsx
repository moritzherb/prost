import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FakeNode, fire, show } from '../testDom';

vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: 'ios' } }) }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
Object.assign(document, { getElementById: () => ({}) });
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
const { default: PopHome } = await import('./PopHome');

const focus = vi.spyOn(FakeNode.prototype, 'focus');
/** How often a field took the focus (that brings the keyboard). */
const keyboards = () => focus.mock.contexts.filter((n) => (n as FakeNode).localName === 'input').length;
beforeEach(() => (vi.useFakeTimers(), void focus.mockClear()));
afterEach(() => vi.useRealTimers());

/** A finger on the first page, pulling it down. */
async function pull(by: number) {
  const ui = await show(<PopHome />);
  await ui.wait(800);
  const page = ui.box.querySelector('.sb-page')!;
  const search = ui.box.querySelector('.os-search')!;
  const move = (type: string, y: number) => act(() => void fire(page, type, { touches: type === 'touchend' ? [] : [{ clientX: 200, clientY: y }] }));
  move('touchstart', 200);
  for (let y = 215; y <= 200 + by; y += 15) (move('touchmove', y), vi.advanceTimersByTime(16));
  return { ...ui, search, bar: ui.box.querySelector('.os-search-bar')!, letGo: () => move('touchend', 0) };
}

it('the search stands ready before a finger comes: nothing is built while it moves', async () => {
  const ui = await show(<PopHome />);
  await ui.wait(800);
  const search = ui.box.querySelector('.os-search')!;
  expect(search.querySelectorAll('.app').length).toBeGreaterThan(3);
  expect([search.hasAttribute('inert'), search.style.opacity, keyboards()]).toEqual([true, '0', 0]);
  await ui.close();
});

it('the finger brings the search itself, on the phone’s animator; let go it is open, nothing else appears', async () => {
  const run = vi.spyOn(FakeNode.prototype, 'animate');
  const ui = await pull(180);
  expect(run).toHaveBeenCalled();
  expect(Number(ui.search.style.opacity)).toBe(1);
  const before = ui.box.all().length;
  ui.letGo();
  // The keyboard only comes up from inside the finger's own event.
  expect(keyboards()).toBe(1);
  expect(ui.box.all().length).toBe(before);
  await ui.wait(400);
  expect([ui.search.matches('.open'), ui.bar.style.transform]).toEqual([true, 'translateY(0px)']);
  ui.tap('Cancel');
  await ui.wait(500);
  expect([ui.search.matches('.open'), ui.search.hasAttribute('inert'), ui.search.style.opacity]).toEqual([false, true, '0']);
  run.mockRestore();
  await ui.close();
});

it('let go too early, it goes back up and no keyboard comes', async () => {
  const ui = await pull(60);
  ui.letGo();
  await ui.wait(500);
  expect([ui.search.matches('.open'), ui.search.hasAttribute('inert'), ui.search.style.opacity, keyboards()]).toEqual([false, true, '0', 0]);
  await ui.close();
});
