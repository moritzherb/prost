import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show } from '../testDom';
import Play from '../screens/Play';
import { AppProvider } from '../state/AppState';
import { GAMES } from './registry';
import { loadGame } from './lazy';

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

const players = ['Anna', 'Ben', 'Cleo', 'Dan'].map((name) => ({ id: name, name, avatar: '🙂', color: '#ffd23f' }));

/** The games whose crew can change while they are played. */
describe.each([
  ['dice-roulette', { mode: 'classic', glass: 'tumbler', cups: [true, true, false, false, false, false], turn: 2, rolls: 2, last: { n: 1, by: 'Ben', filled: true } }],
  ['titanic', { level: 0.1, sink: 0.5, mode: 'shot', turn: 2, pours: 2, sunk: null }],
])('%s: someone leaves the crew in the middle', (id, game) => {
  const up = async (...gone: string[]) => {
    phone.set('prost:players', JSON.stringify(players));
    phone.set(`prost:${id}:game`, JSON.stringify(game));
    const def = GAMES.find((g) => g.id === id)!;
    await loadGame(def);
    const s = await show(
      <AppProvider>
        <Play game={def} />
      </AppProvider>,
    );
    await s.wait(10);
    const name = () => s.box.querySelector('.bd-player-name')!.textContent;
    expect(name()).toBe('Cleo');
    s.tap('The crew');
    await s.wait(300);
    for (const g of gone) {
      s.tap(`Remove ${g}`);
      await s.wait(500);
    }
    // The game takes the new crew once the sheet has gone.
    s.tap('Done');
    await s.wait(300);
    const now = name();
    await s.close();
    return now;
  };

  it('the player on turn stays on when someone before them goes', async () => {
    expect(await up('Anna')).toBe('Cleo');
  });
  it('and when someone after them goes', async () => {
    expect(await up('Dan')).toBe('Cleo');
  });
  it('the next one is on when the player on turn goes', async () => {
    expect(await up('Cleo')).toBe('Dan');
  });
  it('also when someone before them goes at the same time', async () => {
    expect(await up('Anna', 'Cleo')).toBe('Dan');
  });
});
