import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show } from '../testDom';
import { setDevEntitlements } from '../premium/store';
import Play from '../screens/Play';
import { AppProvider } from '../state/AppState';
import { GAMES } from './registry';
import { loadGame } from './lazy';

/** The server as the phone sees it: every call; a finished game pays 5. */
const calls: string[] = [];
let opened = 0;
const server = {
  rpc: async (fn: string) => {
    calls.push(fn);
    return { data: fn === 'session_open' ? `s${++opened}` : fn === 'game_reward' ? { coins: 5, day: null, waiting: false } : 0, error: null };
  },
};
vi.mock('../net/cloud', async (original) => ({
  ...(await original<object>()),
  cloudOn: true,
  alreadySignedIn: async () => server,
  signedIn: async () => server,
}));
const finished = () => calls.filter((c) => c === 'session_finish').length;

beforeEach(() => {
  phone.clear();
  calls.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => {
  setDevEntitlements([]);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The game in its real screen, with a crew of so many. */
async function open(id: string, crew: number, saved: Record<string, unknown> = {}) {
  const players = Array.from({ length: crew }, (_, i) => ({ id: `p${i}`, name: `Name${i}`, avatar: '🙂', color: '#ffd23f' }));
  for (const [k, v] of Object.entries({ players, ...saved })) phone.set(`prost:${k}`, JSON.stringify(v));
  const game = GAMES.find((g) => g.id === id)!;
  await loadGame(game);
  const s = await show(
    <AppProvider>
      <Play game={game} />
    </AppProvider>,
  );
  await s.wait(1500);
  return s;
}

describe('a game that ends is reported on its end screen', () => {
  it('Dice Roulette, clean table: when the last cup is empty, not only when it is left', async () => {
    // Two cups still full after the first four.
    const s = await open('dice-roulette', 2, { 'dice-roulette:game': { mode: 'clean', glass: 'tumbler', cups: [false, false, false, false, true, true], turn: 0, rolls: 4, last: null } });
    let n = 4;
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((a) => {
      (a as unknown as Uint32Array)[0] = n;
      return a;
    });
    s.tap('Roll');
    await s.wait(1500);
    expect(finished()).toBe(0);
    n = 5;
    s.tap('Roll');
    await s.wait(1500);
    expect(s.text()).toContain('drank the last cup');
    expect(finished()).toBe(1);
    await s.close();
  });

  it('Max und Moritz for lives: when one is left', async () => {
    setDevEntitlements(['premium']);
    const s = await open('maexchen', 2, { 'maexchen-scoring': { kind: 'lives', lives: 1 } });
    s.tap('Let’s go');
    s.tap('Shake');
    await s.wait(700);
    s.tap('Announce…');
    s.tap('65');
    s.tap('Announce 65');
    await s.wait(300);
    s.tap('Lift the cup');
    await s.wait(1000);
    expect(finished()).toBe(0);
    s.tap('Count it and go on');
    await s.wait(100);
    expect(s.text()).toContain('Game over');
    expect(finished()).toBe(1);
    await s.close();
  });

  it('5000: what the game paid shows with the standings, however long the win was looked at', async () => {
    const s = await open('five-thousand', 2);
    s.tap('Let’s go');
    // Every roll is five Aces (500): banked nine times by each, the tenth roll wins.
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    for (let i = 0; i < 60 && !s.has('Show the standings'); i++) {
      if (s.has('Roll 5 dice')) s.tap('Roll 5 dice');
      await s.wait(600);
      if (s.has('Take all')) {
        s.tap('Take all');
        s.tap(/^Bank/);
        await s.wait(5000);
      }
    }
    expect(s.text()).toContain('Exactly 5,000');
    await s.wait(4000);
    expect(finished()).toBe(1);
    s.tap('Show the standings');
    await s.wait(500);
    expect(s.box.querySelector('.game-reward')?.textContent).toContain('5');
    // Nothing left to look up or clear away: as on every other end screen.
    expect(s.has('Rules')).toBe(false);
    await s.close();
  });
});
