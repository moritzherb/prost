import { describe, expect, it } from 'vitest';
import { bank, BONUSES, cleanRounds, loserSips, newGame, nextPlayer, play, rollPose, score, throwPigs, POSE_ODDS } from './logic';

describe('schweinerei', () => {
  it('scores two pigs', () => {
    expect(score('side', 'side')).toMatchObject({ kind: 'score', points: 1 });
    expect(score('side-dot', 'side-dot')).toMatchObject({ kind: 'score', points: 1 });
    expect(score('side', 'side-dot').kind).toBe('pig-out');
    // Gemischtes Doppel: Faule Sau + Suhle 5, Haxe + Suhle 10 (like the cards)
    expect(score('side', 'back')).toMatchObject({ points: 5, double: false });
    expect(score('standing', 'back')).toMatchObject({ points: 10, double: false });
    expect(score('snout', 'side-dot')).toMatchObject({ points: 10 });
    // Backe 15
    expect(score('jowl', 'side')).toMatchObject({ points: 15 });
    // Volle Suhle 20
    expect(score('back', 'back')).toMatchObject({ points: 20, double: true, gives: 2 });
    expect(score('standing', 'standing')).toMatchObject({ points: 20, double: true });
    expect(score('snout', 'snout')).toMatchObject({ points: 40, gives: 4 });
    expect(score('jowl', 'jowl')).toMatchObject({ points: 60, gives: 6 });
    expect(score('back', 'snout')).toMatchObject({ points: 15, double: false });
  });

  it('lands each way about as often as real pigs', () => {
    let i = 0;
    const counts: Record<string, number> = {};
    const N = 60000;
    for (; i < N; i++) {
      const p = rollPose();
      counts[p] = (counts[p] ?? 0) + 1;
    }
    for (const [pose, p] of POSE_ODDS) expect(Math.abs(counts[pose] / N - p)).toBeLessThan(0.01);
  });

  it('the pigs touch in about 1 throw in 100', () => {
    const N = 100000;
    let touch = 0;
    for (let i = 0; i < N; i++) if (throwPigs().kind === 'touch') touch++;
    expect(Math.abs(touch / N - 0.01)).toBeLessThan(0.002);
  });

  it('touching and piggyback are rare', () => {
    expect(throwPigs(() => 0.001).kind).toBe('piggyback');
    expect(throwPigs(() => 0.005).kind).toBe('touch');
  });

  it('the bonus throw pays out once a turn, counting pigs over the whole turn', () => {
    // Target 3 × Suhle (index 1): 10 bonus points.
    let g = { ...newGame(2, 0), bonus: { target: 1, count: 0, won: false } };
    expect(BONUSES[1]).toMatchObject({ count: 3, points: 10 });
    g = play(g, score('back', 'side')); // 1 Suhle, +5
    expect(g.turnPts).toBe(5);
    g = play(g, score('back', 'back')); // 3 Suhle: +20 and the bonus +10
    expect(g.bonusNow).toBe(true);
    expect(g.turnPts).toBe(35);
    g = play(g, score('back', 'side')); // no second bonus
    expect(g.turnPts).toBe(40);
    expect(g.bonusNow).toBe(false);
    g = bank(g, () => 0);
    expect(g.bonus).toEqual({ target: 0, count: 0, won: false });
  });

  it('a turn: throw, add up, bank or lose it', () => {
    let g = { ...newGame(3, 0), bonus: { target: 7, count: 0, won: false } };
    g = play(g, score('side', 'back'));
    g = play(g, score('snout', 'side'));
    expect(g.turnPts).toBe(15);
    g = bank(g);
    expect(g.scores).toEqual([15, 0, 0]);
    expect(g.turn).toBe(1);
    g = play(g, score('back', 'side'));
    g = play(g, score('side', 'side-dot'));
    expect(g.ended).toBe(true);
    expect(g.turnPts).toBe(0);
    expect(bank(g)).toBe(g);
    g = { ...nextPlayer(g), bonus: { target: 7, count: 0, won: false } };
    expect(g.turn).toBe(2);
    expect(g.scores).toEqual([15, 0, 0]);
  });

  it('a pig out on the first throw of a turn: no points, throw again', () => {
    let g = { ...newGame(2, 0), bonus: { target: 7, count: 0, won: false } };
    g = play(g, score('side', 'side-dot'));
    expect(g.ended).toBe(false);
    expect(g.freeThrow).toBe(true);
    expect(g.turnPts).toBe(0);
    expect(g.turn).toBe(0);
    // The next throw counts as usual…
    g = play(g, score('back', 'side'));
    expect(g.freeThrow).toBe(false);
    expect(g.turnPts).toBe(5);
    // …and a pig out later in the turn loses it.
    g = play(g, score('side-dot', 'side'));
    expect(g.ended).toBe(true);
    expect(g.turnPts).toBe(0);
    // Only the very first throw: two pig outs in a row end the turn.
    g = play(nextPlayer(g), score('side', 'side-dot'));
    expect(g.ended).toBe(false);
    g = play(g, score('side', 'side-dot'));
    expect(g.ended).toBe(true);
  });

  it('touching pigs lose everything', () => {
    let g = { ...newGame(2, 0), scores: [80, 10] };
    g = play(g, { kind: 'touch' });
    expect(g.scores).toEqual([0, 10]);
    expect(g.ended).toBe(true);
  });

  it('reaching 100 no longer ends the game (owner decision: a set number of rounds)', () => {
    let g = { ...newGame(2, 1), scores: [30, 90], bonus: { target: 7, count: 0, won: false } };
    g = play(g, score('snout', 'side'));
    expect(g.winner).toBe(null);
    expect(g.turnPts).toBe(10);
    expect(loserSips(30)).toBe(7);
    expect(loserSips(95)).toBe(1);
  });

  it('after the last round the most points win; a tie wins together', () => {
    // Two players, two rounds, player 1 starts: turns 1, 0 | 1, 0.
    let g = newGame(2, 1, () => 0, undefined, 2);
    expect([g.round, g.rounds, g.turn]).toEqual([1, 2, 1]);
    g = bank(play(g, score('back', 'back')), () => 0); // player 1: 20
    expect([g.round, g.turn]).toEqual([1, 0]);
    g = nextPlayer(play(play(g, score('back', 'back')), score('side', 'side-dot')), () => 0); // player 0 loses the turn
    expect([g.round, g.turn, g.winner]).toEqual([2, 1, null]);
    g = bank(play(g, score('standing', 'back')), () => 0); // player 1: 30
    expect(g.winner).toBe(null);
    g = bank(play(g, score('snout', 'snout')), () => 0); // player 0: 40, the last turn
    expect(g.winner).toBe(0);
    expect(g.winners).toEqual([0]);
    expect(g.scores).toEqual([40, 30]);
    expect(play(g, score('back', 'back'))).toBe(g);
    expect(bank(g)).toBe(g);

    let h = newGame(2, 0, () => 0, undefined, 1);
    h = bank(play(h, score('back', 'standing')), () => 0);
    h = bank(play(h, score('back', 'standing')), () => 0);
    expect(h.winners).toEqual([0, 1]);
  });

  it('a game lasts 10 rounds unless 5, 15 or 20 are picked', () => {
    expect(newGame(3, 0).rounds).toBe(10);
    expect(cleanRounds(15)).toBe(15);
    expect(cleanRounds(7)).toBe(10);
    expect(cleanRounds(undefined)).toBe(10);
  });
});
