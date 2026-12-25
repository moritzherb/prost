import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAPS } from '../net/protocol';
import { AppProvider } from '../state/AppState';
import { phone, show } from '../testDom';
import type { LazyGame } from './lazy';

/* What every game with several phones has in common. */
const room = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => room.value }));
const { onlineGames } = await import('./registry');

const member = (id: string, name: string) => ({ id, name, avatar: '🙂', color: '#ffd23f', host: id === 'h', online: true, caps: CAPS });
const enter = (role: 'host' | 'guest', myId: string) => {
  room.value = {
    status: 'open',
    role,
    myId,
    code: 'KX7Q',
    members: [member('h', 'Lena'), member('a', 'Tom'), member('b', 'Mia'), member('c', 'Jonas')],
    onGame: () => () => {},
    sendTo: vi.fn(),
    sendToHost: vi.fn(() => true),
    endGame: vi.fn(),
  };
};
const open = async (game: ReturnType<typeof onlineGames>[number]) => {
  const Game = await (game.online as LazyGame<object>).load();
  const s = await show(
    <AppProvider>
      <Game />
    </AppProvider>,
  );
  await vi.dynamicImportSettled();
  await s.wait(20);
  return s;
};

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('a phone waiting for the host', () => {
  it.each(onlineGames().map((g) => [g.id, g] as const))('%s: shows the game’s icon and its name', async (_, game) => {
    enter('guest', 'a');
    const s = await open(game);
    expect(s.box.querySelector('.app-icon')?.querySelector('svg')).toBeTruthy();
    expect(s.box.querySelector('h2')?.textContent).toBe(game.name);
    expect(s.text()).toMatch(/Lena/);
    await s.close();
  });
});
