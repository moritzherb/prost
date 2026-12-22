import { describe, expect, it } from 'vitest';
import { allOrNothing, cleanPenalty, difficulty, flip, newGame, nextRound, onTurn, stay, type Game, type Side } from './logic';

const H: Side = 'heads';
const T: Side = 'tails';
/** A call that's right, or wrong. */
const hit = (g: Game) => flip(g, H, H);
const miss = (g: Game) => flip(g, H, T);

describe('Luck of the Irish', () => {
  it('the starter flips for the round: heads one flip each, tails two', () => {
    const g = newGame(3, 1, 'A sip');
    expect(g).toMatchObject({ phase: 'difficulty', starter: 1, round: 1 });
    expect(onTurn(g)).toBe(1);
    expect(difficulty(g, H)).toMatchObject({ flips: 1, phase: 'call', order: [1, 2, 0] });
    expect(difficulty(g, T).flips).toBe(2);
    expect(flip(g, H, H)).toBe(g); // no calls before the round's flip
  });

  it('a right call is safe; everyone safe: nobody takes the penalty', () => {
    let g = difficulty(newGame(3, 0, 'x'), H);
    g = hit(hit(hit(g)));
    expect(g).toMatchObject({ phase: 'over', losers: [], tally: [0, 0, 0] });
    expect(nextRound(g)).toMatchObject({ starter: 0, round: 2, phase: 'difficulty', status: ['waiting', 'waiting', 'waiting'] });
  });

  it('heads: one miss puts the coin in the middle; staying there with nobody else loses', () => {
    let g = difficulty(newGame(3, 0, 'x'), H);
    g = miss(g);
    expect(g).toMatchObject({ phase: 'choice', status: ['middle', 'waiting', 'waiting'] });
    g = stay(g);
    g = hit(hit(g));
    expect(g).toMatchObject({ phase: 'over', losers: [0], tally: [1, 0, 0] });
  });

  it('tails: two flips; a right second call is still safe', () => {
    let g = difficulty(newGame(2, 0, 'x'), T);
    g = miss(g);
    expect(g).toMatchObject({ phase: 'call', used: 1, status: ['waiting', 'waiting'] });
    g = hit(g);
    expect(g.status[0]).toBe('safe');
    expect(onTurn(g)).toBe(1);
  });

  it('all or nothing: right is safe, wrong loses the round outright', () => {
    let g = miss(difficulty(newGame(3, 0, 'x'), H));
    g = allOrNothing(g);
    expect(g).toMatchObject({ phase: 'call', allIn: true });
    expect(hit(g).status[0]).toBe('safe');
    // Wrong: player 0 loses, even though player 1's coin is also in the middle.
    g = miss(g);
    expect(g.status[0]).toBe('lost');
    g = hit(stay(miss(g)));
    expect(g).toMatchObject({ phase: 'over', losers: [0], tally: [1, 0, 0] });
  });

  it('all or nothing works on the round with two flips too, after both are used', () => {
    let g = miss(miss(difficulty(newGame(2, 0, 'x'), T)));
    expect(g.phase).toBe('choice');
    g = hit(allOrNothing(g));
    expect(g.status[0]).toBe('safe');
  });

  it('several coins in the middle play on among themselves until one is left', () => {
    let g = difficulty(newGame(4, 0, 'x'), H);
    g = stay(miss(g)); // 0 middle
    g = hit(g); // 1 safe
    g = stay(miss(g)); // 2 middle
    g = stay(miss(g)); // 3 middle
    expect(g).toMatchObject({ phase: 'call', playoff: 1, order: [0, 2, 3], status: ['waiting', 'safe', 'waiting', 'waiting'] });
    g = hit(g); // 0 safe
    g = stay(miss(g)); // 2 middle
    g = stay(miss(g)); // 3 middle
    expect(g).toMatchObject({ playoff: 2, order: [2, 3] });
    g = hit(g);
    g = stay(miss(g));
    expect(g).toMatchObject({ phase: 'over', losers: [3], tally: [0, 0, 0, 1] });
  });

  it('a play-off where everyone calls right is played again by the same players', () => {
    let g = difficulty(newGame(3, 0, 'x'), H);
    g = stay(miss(g));
    g = stay(miss(g));
    g = hit(g);
    expect(g.order).toEqual([0, 1]);
    g = hit(hit(g));
    expect(g).toMatchObject({ phase: 'call', playoff: 2, order: [0, 1], status: ['waiting', 'waiting', 'safe'] });
  });

  it('the unlucky player starts the next round', () => {
    let g = difficulty(newGame(3, 0, 'x'), H);
    g = hit(stay(miss(hit(g))));
    expect(g.losers).toEqual([1]);
    g = nextRound(g);
    expect(g).toMatchObject({ starter: 1, round: 2, losers: [], tally: [0, 1, 0] });
    expect(nextRound(g)).toBe(g); // only once a round is over
  });

  it('two outright losers both take the penalty; the first of them from the starter starts next', () => {
    let g = difficulty(newGame(3, 1, 'x'), H);
    g = miss(allOrNothing(miss(g))); // 1 lost
    g = hit(g); // 2 safe
    g = miss(allOrNothing(miss(g))); // 0 lost
    expect(g).toMatchObject({ phase: 'over', losers: [1, 0], tally: [1, 1, 0] });
    expect(nextRound(g).starter).toBe(1);
  });

  it('refuses moves out of order and bad sides', () => {
    const g = difficulty(newGame(2, 0, 'x'), H);
    expect(allOrNothing(g)).toBe(g);
    expect(stay(g)).toBe(g);
    expect(flip(g, 'edge' as Side, H)).toBe(g);
    expect(difficulty(g, T)).toBe(g);
    expect(() => newGame(1, 0, 'x')).toThrow();
  });

  it('tidies the penalty, with a fallback when it is empty', () => {
    expect(cleanPenalty('  two   sips ', 'A sip')).toBe('two sips');
    expect(cleanPenalty('   ', 'A sip')).toBe('A sip');
    expect(cleanPenalty(undefined, 'A sip')).toBe('A sip');
    expect(cleanPenalty('x'.repeat(100), 'A sip')).toHaveLength(60);
  });
});
