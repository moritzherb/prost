import { phone, show } from '../testDom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/* The arrow at the top leads to the screen this one was opened from. */
vi.stubGlobal('HashChangeEvent', class { constructor(public type: string) {} });
const to = (state: string | null, _: string, hash: string) => void ((location.hash = hash), Object.assign(history, { state }));
vi.stubGlobal('history', { state: null, pushState: to, replaceState: to, back() {} });
Object.assign(document, { getElementById: () => null });
Object.defineProperty(document.documentElement, 'classList', { value: { toggle() {}, contains: () => false, add() {}, remove() {} } });
vi.mock('../state/AppState', async (real) => ({ ...(await real<object>()), useApp: () => ({ players: [], settings: {}, replacePlayers() {} }) }));
const room = vi.hoisted(() => ({ value: {} as object }));
vi.mock('../net/RoomProvider', () => ({ useRoom: () => room.value }));
const { backTo, navigate, paths } = await import('../lib/router');
const { default: Library } = await import('./Library');
const { default: Profile } = await import('./Profile');
const { default: Room } = await import('./Room');

Object.assign(location, { hostname: 'app.invalid' });
const at = () => location.hash.replace('#', '');
const back = () => navigate(backTo(paths.home));
beforeEach(() => {
  vi.useFakeTimers();
  phone.clear();
  room.value = { status: 'idle', role: null, code: null, members: [], message: null };
  document.body.textContent = '';
  navigate(paths.home);
});

describe('the way back', () => {
  it('from a game opened in the list of all games: the list, in its category, then where the list was opened', async () => {
    navigate(paths.games(), paths.hub('discover'));
    // Another category is the same screen: its way back stays.
    navigate(paths.games('dice'));
    const ui = await show(<Library category="dice" />);
    expect(ui.box.querySelectorAll('.chip').filter((c) => c.getAttribute('aria-pressed') === 'true').length).toBe(1);
    ui.tap(/Max und Moritz/);
    await ui.close();
    expect(at()).toMatch(/^\/games\/\w/);
    back();
    expect(at()).toBe(paths.games('dice'));
    back();
    expect(at()).toBe(paths.hub('discover'));
  });

  it('from the profile: where it was opened (a room to join, with its code)', async () => {
    navigate(paths.join('ABCD'));
    navigate(paths.profile, paths.join('ABCD'));
    const ui = await show(<Profile />);
    ui.tap('Back');
    expect(at()).toBe('/join/ABCD');
    await ui.close();
  });

  it('from the profile opened on the way into a room: that room, with its code', async () => {
    navigate(paths.join('ABCD'));
    const ui = await show(<Room joinCode="ABCD" />);
    ui.tap(/photo to your profile/);
    expect(at()).toBe(paths.profile);
    back();
    expect(at()).toBe('/join/ABCD');
    await ui.close();
  });

  it('from the player list filled in a room: the room', async () => {
    const member = (id: string) => ({ id, name: id, avatar: '🙂', color: '#ffd23f', host: id === 'a', online: true, caps: [] });
    room.value = { status: 'open', role: 'host', code: 'KX7Q', myId: 'a', members: [member('a'), member('b')], message: null };
    navigate(paths.room);
    const ui = await show(<Room joinCode={null} />);
    ui.tap(/Use as player list/);
    expect(at()).toBe(paths.players());
    back();
    expect(at()).toBe(paths.room);
    await ui.close();
  });

  it('never goes round in circles', () => {
    navigate(paths.settings);
    navigate(paths.hub('friends'), paths.settings);
    navigate(paths.settings, paths.hub('friends'));
    back();
    expect(at()).toBe(paths.home);
    navigate(paths.hub('friends'));
    navigate(paths.settings, paths.hub('friends'));
    back();
    expect(at()).toBe(paths.hub('friends'));
    navigate(paths.home);
    navigate(paths.hub('coins'), paths.hub('shop'));
    navigate(paths.home);
    navigate(paths.hub('shop'), paths.hub('coins'));
    navigate(paths.room);
    expect(at()).toBe(paths.room);
  });
});
