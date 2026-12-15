import { describe, expect, it } from 'vitest';
import { addWords, cleanWords, currentWord, endTurn, got, guesserOf, leader, newGame, splitTeams, TARGET, teamsReady } from './logic';

describe('Reverse Charades', () => {
  it('splits the crew into two teams', () => {
    expect(splitTeams(7)).toEqual([[0, 2, 4, 6], [1, 3, 5]]);
    expect(teamsReady([[0, 1], [2, 3]])).toBe(true);
    expect(teamsReady([[0, 1, 2, 3, 4], [5]])).toBe(false);
  });

  it('tidies the typed words', () => {
    expect(cleanWords([' Pizza ', 'pizza', '', 'Ice  cream', '   '])).toEqual(['Pizza', 'Ice cream']);
  });

  it('scores each word got, and the first team to 11 wins at once', () => {
    let g = newGame([[0, 2, 4], [1, 3, 5]], Array.from({ length: 30 }, (_, i) => `w${i}`));
    for (let i = 0; i < TARGET - 1; i++) g = got(g);
    expect(g.scores).toEqual([10, 0]);
    expect(g.winner).toBeNull();
    g = got(g);
    expect(g.winner).toBe(0);
    expect(got(g)).toBe(g);
    expect(endTurn(g)).toBe(g);
  });

  it('keeps the word on screen when time runs out, and the other team plays', () => {
    let g = newGame([[0, 2, 4], [1, 3, 5]], ['a', 'b', 'c']);
    const w = currentWord(g);
    g = endTurn(g);
    expect(g.team).toBe(1);
    expect(g.pool).toHaveLength(3);
    expect(g.pool[2]).toBe(w);
  });

  it('rotates the guesser inside each team', () => {
    let g = newGame([[0, 2, 4], [1, 3]], ['a', 'b', 'c', 'd']);
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) {
      seen.push(guesserOf(g));
      g = endTurn(g);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 1]);
  });

  it('has nothing to show when the words run out; more can be added', () => {
    let g = newGame([[0, 2, 4], [1, 3, 5]], ['a']);
    g = got(g);
    expect(currentWord(g)).toBeNull();
    expect(got(g)).toBe(g);
    g = addWords(g, ['b', 'B', 'c']);
    expect(g.pool.sort()).toEqual(['b', 'c']);
    expect(leader(g)).toBe(0);
  });
});
