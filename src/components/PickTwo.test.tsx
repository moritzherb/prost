import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show } from '../testDom';
import Pairs from '../games/pairs/Pairs';
import Trash from '../games/trash/Trash';
import TwentyWords from '../games/twenty-words/TwentyWords';
import type { GameProps } from '../games/types';
import War from '../games/war/War';
import { AppProvider, type Player } from '../state/AppState';

const [lena, tom, mia] = ['Lena', 'Tom', 'Mia'].map((name, i): Player => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
const screen = (Game: (p: GameProps) => unknown, players: Player[]) => {
  const C = Game as React.ComponentType<GameProps>;
  return (
    <AppProvider>
      <C players={players} exit={() => {}} />
    </AppProvider>
  );
};

beforeEach(() => {
  phone.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

describe('a duel when the crew changes on its setup screen', () => {
  // The picker is only there with three or more, so with two left they play, whoever was picked.
  it.each([
    ['War', War],
    ['Pairs', Pairs],
    ['20 Words', TwentyWords],
    ['Trash', Trash],
  ])('%s: a picked player is taken out of three', async (_name, Game) => {
    const s = await show(screen(Game, [lena, tom, mia]));
    await s.render(screen(Game, [tom, mia]));
    expect(s.text()).not.toContain('Pick two players');
    expect(s.text()).toContain('Mia');
    await s.close();
  });

  it('Pairs: a friend joins someone who opened it alone', async () => {
    const s = await show(screen(Pairs, [lena]));
    await s.render(screen(Pairs, [lena, tom]));
    s.tap('Deal the cards');
    expect(s.has('Pick two players')).toBe(false);
    expect(s.box.querySelectorAll('.pr-cell').length).toBeGreaterThan(0);
    await s.close();
  });
});
