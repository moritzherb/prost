import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppProvider } from '../../state/AppState';
import { FiveThousandTable } from './FiveThousand';
import { newGame, type Face, type Game, type TurnEnd } from './logic';

const players = ['Lena', 'Tom'].map((name, i) => ({ id: `p${i}`, name, avatar: '🙂', color: '#ffd23f' }));
const over = (end: TurnEnd): Game => {
  const g = newGame(2, 0);
  return { ...g, phase: 'over', end, turn: { ...g.turn, roll: [9, 11, 12, 13, 13] as Face[], cup: 0, rolls: 1 } };
};
const table = (g: Game) =>
  renderToStaticMarkup(
    <AppProvider>
      <FiveThousandTable g={g} setG={() => {}} picked={[]} setPicked={() => {}} players={players as never} known />
    </AppProvider>,
  );

describe('5000 after a turn', () => {
  it('the Next button fills up and moves on by itself, after the stamp', () => {
    const out = table(over({ kind: 'nothing', lost: 0, penalty: 0 }));
    expect(out).toMatch(/class="big-btn big-btn-xl big-btn-light bd-auto-next fk-after-stamp"[^>]*>[^]*Next:/);
  });

  it('waits longer after a bank, while the points fly into the bank', () => {
    expect(table(over({ kind: 'banked', gained: 350 }))).toContain('bd-auto-next fk-after-stamp banked');
  });

  it('after a win there is no Next, only the standings', () => {
    const out = table(over({ kind: 'won' }));
    expect(out).not.toContain('bd-auto-next');
    expect(out).toContain('Show the standings');
  });

  it('the win lies over the board, where a turn’s stamp lands, not under it', () => {
    const out = table(over({ kind: 'won' }));
    expect(out).toContain('class="fk-burst"');
    expect(out.indexOf('class="fk-burst"')).toBeLessThan(out.indexOf('class="fk-below"'));
  });
});
