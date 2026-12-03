import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import { canPlay, hasPlay, newGame, nextRound, play, tournamentOver, type Game } from './logic';
import { allowedPresident, CLASSIC_PRESIDENT, cleanPresident, type PresidentRules } from './premium';

const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });

/** Seat 0 up, four players, hands given. */
function playing(rules: PresidentRules | undefined, hands: Card[][], over: Partial<Game> = {}): Game {
  const g = newGame(4);
  return { ...g, ...(rules ? { rules } : {}), hands, turn: 0, ...over };
}

describe('President custom rules', () => {
  it('Reverse: low beats high, and the 7 closes the trick', () => {
    const rules = { ...CLASSIC_PRESIDENT, mode: 'reverse' as const };
    const g = playing(rules, [[c(8), c(7)], [c(9), c(12)], [c(10)], [c(11)]], { trick: [{ by: 3, cards: [c(10, 'hearts')] }] });
    expect(canPlay(g, 0, [c(8)])).toBe(true);
    expect(canPlay({ ...g, turn: 1 }, 1, [c(12)])).toBe(false);
    const closed = play(g, 0, [c(7)]);
    expect(closed.trick).toEqual([]);
    expect(closed.turn).toBe(0);
  });

  it('Chaos: four of a kind start a revolution until the round ends', () => {
    const rules = { ...CLASSIC_PRESIDENT, mode: 'chaos' as const };
    const four = [c(9), c(9, 'hearts'), c(9, 'clubs'), c(9, 'diamonds')];
    const g = play(playing(rules, [[...four, c(13)], [c(8), c(12)], [c(10)], [c(11)]]), 0, four);
    expect(g.flipped).toBe(true);
    // A new trick: Seat 1 leads an 8; a King no longer beats it, a 7 would.
    const lead = { ...g, trick: [{ by: 1, cards: [c(8)] }], turn: 0 };
    expect(canPlay(lead, 0, [c(13)])).toBe(false);
    expect(hasPlay(lead, 0)).toBe(false);
    // The classic game: no revolution.
    expect(play(playing(undefined, [[...four, c(13)], [c(8)], [c(10)], [c(11)]]), 0, four).flipped).toBeUndefined();
  });

  it('the exchange: how many cards (0 = none), and the vice one fewer', () => {
    const done = (rules: PresidentRules): Game => ({ ...playing(rules, [[], [], [], []]), phase: 'done', out: [0, 1, 2, 3] });
    const three = nextRound(done({ ...CLASSIC_PRESIDENT, exchange: 3 }));
    expect(three.owed).toEqual([
      { from: 0, to: 3, n: 3 },
      { from: 1, to: 2, n: 2 },
    ]);
    const none = nextRound(done({ ...CLASSIC_PRESIDENT, exchange: 0 }));
    expect(none.owed).toEqual([]);
    expect(none.phase).toBe('play');
  });

  it('a tournament counts places each round and ends after the set number', () => {
    const rules = { ...CLASSIC_PRESIDENT, rounds: 3 };
    const g = play(playing(rules, [[c(14)], [c(8), c(9)], [], []], { out: [2, 3] }), 0, [c(14)]);
    expect(g.phase).toBe('done');
    // Places 2, 3, 0, 1 of four: 3, 2, 1, 0 points.
    expect(g.points).toEqual([1, 0, 3, 2]);
    expect(nextRound(g).round).toBe(2);
    const last = { ...g, round: 3 };
    expect(tournamentOver(last)).toBe(true);
    expect(nextRound(last)).toBe(last);
  });

  it('Chaos: four Aces still close the trick (and start the revolution)', () => {
    const rules = { ...CLASSIC_PRESIDENT, mode: 'chaos' as const };
    const aces = [c(14), c(14, 'hearts'), c(14, 'clubs'), c(14, 'diamonds')];
    const g = play(playing(rules, [[...aces, c(8)], [c(9)], [c(10)], [c(11)]]), 0, aces);
    expect(g.flipped).toBe(true);
    expect(g.trick).toEqual([]);
  });

  it('a damaged or missing value is the classic one, not 0', () => {
    expect(cleanPresident({ exchange: null })).toEqual(CLASSIC_PRESIDENT);
    expect(cleanPresident({ exchange: '' })).toEqual(CLASSIC_PRESIDENT);
    expect(cleanPresident({ exchange: true })).toEqual(CLASSIC_PRESIDENT);
  });

  it('only real values; without Premium the classic game', () => {
    expect(cleanPresident({ exchange: 9, mode: 'x', rounds: 4 })).toEqual({ ...CLASSIC_PRESIDENT, exchange: 3 });
    const custom = { exchange: 1, mode: 'reverse', rounds: 5 };
    expect(allowedPresident(custom, () => false)).toEqual(CLASSIC_PRESIDENT);
    expect(allowedPresident(custom, (id) => id === 'president.rules')).toEqual({ exchange: 1, mode: 'classic', rounds: 0 });
    expect(allowedPresident(custom, () => true)).toEqual(custom);
  });
});
