import { describe, expect, it } from 'vitest';
import { newGame, nextRound, roll, roundOver, tally } from './logic';

const rolls = (players: number, values: number[], starter = 0) => values.reduce((g, v) => roll(g, players, v), newGame(players, starter));

describe('Ready Steady Go', () => {
  it('only sixes hand out roles; every roll passes the die on', () => {
    const g = rolls(3, [2, 5, 6, 1]);
    expect(g.roles).toEqual([2]);
    expect(g.current).toBe(1);
    expect(g.last).toEqual({ by: 0, value: 1 });
  });

  it('first 6 chooses, second buys, third drinks; then the round is over', () => {
    const g = rolls(3, [6, 3, 6, 4, 6]);
    expect(g.roles).toEqual([0, 2, 1]);
    expect(roundOver(g)).toBe(true);
    expect(roll(g, 3, 6)).toBe(g); // no more rolls until the next round
  });

  it('one player can get more than one role', () => {
    // Player 0 rolls a 6 on each of their turns.
    const g = rolls(3, [6, 1, 1, 6, 2, 2, 6]);
    expect(g.roles).toEqual([0, 0, 0]);
    expect(tally(g, 3)[0]).toEqual({ choose: 1, buy: 1, drink: 1 });
  });

  it('the next round clears the roles and keeps the rotation', () => {
    let g = rolls(4, [6, 6, 6]);
    expect(g.current).toBe(3);
    g = nextRound(g);
    expect(g).toMatchObject({ roles: [], round: 2, last: null, current: 3, history: [[0, 1, 2]] });
    expect(nextRound(g)).toBe(g); // not before three sixes
    expect(tally(g, 4).map((r) => r.choose + r.buy + r.drink)).toEqual([1, 1, 1, 0]);
  });

  it('ignores impossible rolls', () => {
    const g = newGame(3, 0);
    expect(roll(g, 3, 0)).toBe(g);
    expect(roll(g, 3, 7)).toBe(g);
    expect(roll(g, 3, 3.5)).toBe(g);
  });

  it('starts with the chosen player, or the first one if that seat doesn’t exist', () => {
    expect(newGame(3, 2).current).toBe(2);
    expect(newGame(3, 5).current).toBe(0);
  });
});
