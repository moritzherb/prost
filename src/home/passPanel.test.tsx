import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fire, show } from '../testDom';

vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: { phone: 'ios' } }) }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => ({ status: 'idle', code: null, members: [] }) }));
Object.assign(document, { getElementById: () => ({}) });
vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
const { default: PopHome } = await import('./PopHome');

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('the Season Pass slides in with the finger and out again: it is in sight until it is really gone', async () => {
  const ui = await show(<PopHome />);
  const page = ui.box.querySelector('.sb-page')!;
  const panel = ui.box.querySelector('.pass-panel')!;
  const finger = (type: string, x: number) => act(() => void fire(page, type, { touches: type === 'touchend' ? [] : [{ clientX: x, clientY: 300 }] }));
  finger('touchstart', 20);
  for (let x = 40; x <= 300; x += 20) (finger('touchmove', x), vi.advanceTimersByTime(16));
  expect(panel.style.visibility).toBe('visible');
  finger('touchend', 0);
  await ui.wait(600);
  expect([panel.matches('.open'), panel.style.transform, panel.style.visibility]).toEqual([true, 'translate3d(0%, 0, 0)', '']);
  ui.tap('Home');
  expect([panel.matches('.open'), panel.style.visibility]).toEqual([false, 'visible']);
  await ui.wait(600);
  expect([panel.style.transform, panel.style.visibility]).toEqual(['translate3d(-100%, 0, 0)', '']);
  await ui.close();
});
