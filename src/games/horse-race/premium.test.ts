import { describe, expect, it } from 'vitest';
import { newDeck, type Card, type Suit } from '../../lib/cards';
import { newRace, racePoints, sideRows, step, type Race } from './logic';
import { allowedRace, CLASSIC_RACE, cleanRace, isClassic, stakeMax } from './premium';

const c = (suit: Suit, value = 5): Card => ({ value, suit });

describe('Horse Race Premium', () => {
  it('fewer side cards: spread over the track, the rest stay in the deck', () => {
    expect(sideRows(6, 6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(sideRows(6, 3)).toEqual([2, 4, 6]);
    expect(sideRows(6, 0)).toEqual([]);
    const r = newRace(6, newDeck(), undefined, { sides: 3 });
    expect(r.side.filter(Boolean)).toHaveLength(3);
    expect(r.side[0]).toBeNull();
    expect(r.deck).toHaveLength(52 - 4 - 3);
  });

  it('a row without a side card turns nothing over', () => {
    const r0 = newRace(3, newDeck(), undefined, { sides: 0 });
    const r = step({ ...r0, deck: [c('hearts'), c('hearts')] });
    expect(r.pos.hearts).toBe(1);
    expect(r.queue).toEqual([]);
  });

  it('a longer track than the free one', () => {
    const r = newRace(12, newDeck());
    expect(r.side).toHaveLength(12);
  });

  /** A Mystery race whose row-1 side card is `card` with `effect`. */
  const mystery = (card: Card, effect: 'boost' | 'back' | 'still', deck: Card[]): Race => {
    const r = newRace(4, newDeck(), undefined, { mystery: true });
    return { ...r, side: r.side.map((x, i) => (i === 0 ? { card, open: false, effect } : x && { ...x, effect: undefined })), deck };
  };

  it('mystery: boost moves the side card’s Ace two rows', () => {
    let r = mystery(c('spades'), 'boost', [c('hearts')]);
    r = step(step(r));
    expect(r.pos.spades).toBe(2);
    expect(r.last).toMatchObject({ kind: 'side', effect: 'boost' });
  });

  it('mystery: back moves the side card’s Ace one row down (never below the start)', () => {
    let r = mystery(c('spades'), 'back', [c('spades'), c('spades'), c('hearts')]);
    r = step(step(r)); // spades to 2
    r = step(r); // hearts to 1: the side card, spades back to 1
    r = step(r);
    expect(r.pos.spades).toBe(1);
    const z = step(step(mystery(c('clubs'), 'back', [c('hearts')])));
    expect(z.pos.clubs).toBe(0);
  });

  it('mystery: still moves nothing', () => {
    const r = step(step(mystery(c('spades'), 'still', [c('hearts')])));
    expect(r.pos.spades).toBe(0);
  });

  it('points for a race: double the stake for the winner, minus the stake else, plus the rows given out', () => {
    let r = newRace(3, newDeck(), ['hearts', 'clubs']);
    r = { ...r, winner: 'hearts', log: [{ kind: 'side', card: c('spades'), row: 2, by: 'hearts' }, { kind: 'side', card: c('spades'), row: 1, by: 'clubs' }] };
    expect(racePoints(r, 'hearts', 3)).toBe(6 + 2);
    expect(racePoints(r, 'clubs', 3)).toBe(-3 + 1);
  });

  it('only real values; the most a stake can be never goes past the classic 10 sips', () => {
    expect(cleanRace({ rows: 99, sides: 99, mode: 'x', races: 4, betting: 'beer', maxStake: 50 })).toEqual({ ...CLASSIC_RACE, rows: 12, sides: 12 });
    expect(cleanRace({ rows: 4, sides: 9 }).sides).toBe(4);
    expect(stakeMax({ ...CLASSIC_RACE, maxStake: 3 })).toBe(3);
    expect(stakeMax(CLASSIC_RACE)).toBe(10);
  });

  it('without Premium the classic race at a free track length; the championship never drinks', () => {
    const r = cleanRace({ rows: 10, sides: 4, mode: 'championship', races: 5, betting: 'sips', maxStake: 4 });
    expect(allowedRace(r, () => false)).toEqual({ ...CLASSIC_RACE, rows: 8, sides: 8 });
    expect(allowedRace({ ...r, rows: 7, sides: 7 }, () => false)).toEqual({ ...CLASSIC_RACE, rows: 7, sides: 7 });
    expect(allowedRace(r, (id) => id === 'horse-race.modes')).toMatchObject({ mode: 'championship', races: 5, betting: 'points' });
    expect(allowedRace(r, (id) => id === 'horse-race.betting')).toMatchObject({ betting: 'sips', maxStake: 4 });
    expect(allowedRace(r, (id) => id === 'horse-race.settings')).toMatchObject({ rows: 10, sides: 4 });
    expect(isClassic(CLASSIC_RACE)).toBe(true);
  });

  it('a track longer than the free 8 rows is played for points: a side card never gives out more sips than in the classic race', () => {
    const long = cleanRace({ rows: 12, betting: 'sips' });
    expect(allowedRace(long, () => true).betting).toBe('points');
    expect(allowedRace({ ...long, rows: 8 }, () => true).betting).toBe('sips');
  });
});
