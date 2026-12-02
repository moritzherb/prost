import { describe, expect, it } from 'vitest';
import { addGame, cleanTour, leaders, newTour, tourOver } from './tournament';

describe('tournament', () => {
  it('adds up each game and ends after the set number', () => {
    let t = newTour(3, 3);
    t = addGame(t, [1, 0, 0]);
    t = addGame(t, [0, 1, 0]);
    expect(tourOver(t)).toBe(false);
    t = addGame(t, [1, 0, 0]);
    expect(tourOver(t)).toBe(true);
    expect(t.score).toEqual([2, 1, 0]);
    expect(leaders(t, 'high')).toEqual([0]);
    expect(leaders(t, 'low')).toEqual([2]);
    // Nothing is added once it's over.
    expect(addGame(t, [5, 5, 5])).toBe(t);
  });
  it('ties share the lead', () => {
    expect(leaders({ games: 2, played: 2, score: [1, 1, 0] }, 'high')).toEqual([0, 1]);
  });
  it('a damaged one from storage or a peer is refused', () => {
    expect(cleanTour({ games: 99, played: 0, score: [0, 0] }, 2)).toBeNull();
    expect(cleanTour({ games: 3, played: 1, score: [0] }, 2)).toBeNull();
    expect(cleanTour({ games: 3, played: 1, score: [1, 0] }, 2)).toEqual({ games: 3, played: 1, score: [1, 0] });
    expect(cleanTour(null, 2)).toBeNull();
  });
});
