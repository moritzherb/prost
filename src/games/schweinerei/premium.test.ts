import { describe, expect, it } from 'vitest';
import { bank, bonusOf, loserSips, newGame, play, score, targetOf, type Game } from './logic';
import { allowedRules, cleanRules, tournamentWinner } from './premium';

const rand0 = () => 0;

describe('risk mode', () => {
  it('scoring throws count double', () => {
    const g = newGame(2, 0, rand0, { risk: true });
    const after = play(g, score('back', 'standing'));
    expect(after.turnPts).toBe(20);
  });
  it('a Faule Sau also costs 10 points from the pen (never below 0)', () => {
    let g: Game = { ...newGame(2, 0, rand0, { risk: true }), scores: [25, 0] };
    g = play(g, score('back', 'back'));
    g = play(g, score('side', 'side-dot'));
    expect(g.scores[0]).toBe(15);
    let h: Game = { ...newGame(2, 0, rand0, { risk: true }), scores: [4, 0] };
    h = play(h, score('back', 'back'));
    h = play(h, score('side', 'side-dot'));
    expect(h.scores[0]).toBe(0);
  });
  it('without it, the classic game', () => {
    expect(play(newGame(2, 0, rand0), score('back', 'standing')).turnPts).toBe(10);
  });
});

describe('custom challenges and target', () => {
  const rules = { target: 50, bonuses: [{ count: 1, poses: ['back' as const], points: 5 }] };
  it('the game’s own bonus throws and target', () => {
    const g = newGame(2, 0, rand0, rules);
    expect(bonusOf(g)).toEqual(rules.bonuses[0]);
    expect(targetOf(g)).toBe(50);
    const won = play({ ...g, scores: [40, 0] }, score('back', 'snout'));
    expect(won.winner).toBe(0); // 15 + 5 bonus reaches 50
  });
  it('the bonus after a bank comes from the same list', () => {
    let g = play(newGame(2, 0, rand0, rules), score('back', 'back'));
    g = bank(g, rand0);
    expect(bonusOf(g)).toEqual(rules.bonuses[0]);
  });
  it('the sips at the end never go past 10, whatever the target', () => {
    expect(loserSips(0)).toBe(10);
    expect(loserSips(0, 300)).toBe(10);
    expect(loserSips(290, 300)).toBe(1);
  });
  it('checks rules: sensible counts, poses, points and target; Premium only', () => {
    const raw = { target: 150, risk: true, bonuses: [{ count: 2, poses: ['snout'], points: 20 }, { count: 0, poses: [], points: 5 }, { count: 3, poses: ['wings'], points: 10 }] };
    expect(cleanRules(raw)).toEqual({ target: 150, risk: true, bonuses: [{ count: 2, poses: ['snout'], points: 20 }] });
    expect(cleanRules({ target: 9999, bonuses: [] })).toEqual({ target: 300, risk: false });
    expect(allowedRules(raw, () => false)).toEqual({});
    expect(allowedRules(raw, (id) => id === 'schweinerei.risk')).toEqual({ risk: true });
  });
});

describe('tournament', () => {
  it('best of 3, 5 or 7: the first to win most of them', () => {
    expect(tournamentWinner({ a: 1, b: 1 }, 3)).toBeNull();
    expect(tournamentWinner({ a: 2, b: 1 }, 3)).toBe('a');
    expect(tournamentWinner({ a: 2, b: 2, c: 0 }, 5)).toBeNull();
    expect(tournamentWinner({ a: 3, b: 2 }, 5)).toBe('a');
  });
});
