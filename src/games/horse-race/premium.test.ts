import { describe, expect, it } from 'vitest';
import { newDeck, type Card, type Suit } from '../../lib/cards';
import { shuffle } from '../../lib/random';
import { EFFECTS, newRace, racePoints, sideRows, sipsForRow, step, winnings, type Effect, type Race } from './logic';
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

  it('every track is won in the end: an empty deck is made again of the turned cards', () => {
    for (const rows of [3, 8, 12])
      for (const mystery of [false, true])
        for (let i = 0; i < 20; i++) {
          let r = newRace(rows, shuffle(newDeck()), ['hearts'], { mystery });
          for (let n = 0; !r.winner && n < 1000; n++) r = step(r);
          expect(r.winner).toBe('hearts');
        }
  });

  it('no Ace and no side card gets into the new deck', () => {
    const r = step({ ...newRace(12, shuffle(newDeck()), undefined, { sides: 5 }), deck: [] });
    const all = [...r.deck, r.last!.card, ...r.side.flatMap((s) => (s ? [s.card] : []))];
    expect(new Set(all.map((x) => `${x.value}${x.suit}`)).size).toBe(48);
    expect(all).toHaveLength(48);
    expect(all.some((x) => x.value === 14)).toBe(false);
  });

  /** A Mystery race whose row-1 side card is `card` with `effect`. */
  const mystery = (card: Card, effect: 'boost' | 'back' | 'still', deck: Card[]): Race => {
    const r = newRace(4, newDeck(), undefined, { mystery: true });
    return { ...r, side: r.side.map((x, i) => (i === 0 ? { card, open: false, effect } : x && { ...x, effect: undefined })), deck };
  };

  it('mystery: boost moves the side card’s Ace two rows', () => {
    let r = mystery(c('spades'), 'boost', [c('hearts')]);
    r = step(step(r));
    expect(r.pos.spades).toBe(0);
    r = step(r);
    expect(r.pos.spades).toBe(2);
    expect(r.last).toMatchObject({ kind: 'side', effect: 'boost' });
  });

  it('mystery: back moves the side card’s Ace one row down (never below the start)', () => {
    let r = mystery(c('spades'), 'back', [c('spades'), c('spades'), c('hearts')]);
    r = step(r); // spades to 1: the first into row 1
    r = step(r); // its side card is turned over
    expect(r.pos.spades).toBe(1);
    r = step(r); // spades falls back to the start
    expect(r.pos.spades).toBe(0);
    r = step(step(r)); // spades to 1, hearts to 1
    expect(r.pos.spades).toBe(1);
    const z = step(step(step(mystery(c('clubs'), 'back', [c('hearts')]))));
    expect(z.pos.clubs).toBe(0);
  });

  it('mystery: still moves nothing', () => {
    const r = step(step(mystery(c('spades'), 'still', [c('hearts')])));
    expect(r.pos.spades).toBe(0);
    expect(r.pending).toBeNull();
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

  describe('drinking safety: a Mystery Race never gives out more sips than the classic race', () => {
    const finish = (r: Race) => {
      for (let n = 0; !r.winner && (r.deck.length || r.queue.length || r.pending); n++) {
        if (n > 500) throw new Error('race never ends');
        r = step(r);
      }
      return r;
    };
    /** The sips side cards give out in a race (the only sips besides the stakes). */
    const sideSips = (r: Race) => r.log.reduce((n, s) => n + (s.kind === 'side' ? sipsForRow(s.row) : 0), 0);
    const bound = (rows: number, sides: number) => sideRows(rows, sides).reduce((a, b) => a + b, 0);
    /** The same deal, every side card with `effect` (or random ones, as dealt). */
    const mystery = (rows: number, sides: number, deck: ReturnType<typeof newDeck>, effect?: Effect | 'none') => {
      const r = newRace(rows, deck, undefined, { sides, mystery: true });
      return effect ? { ...r, side: r.side.map((x) => x && (effect === 'none' ? { card: x.card, open: false } : { ...x, effect })) } : r;
    };

    it('the classic race turns over every side card once: its side sips are always the sum of those rows', () => {
      for (const [rows, sides] of [[5, 5], [8, 8], [12, 12], [10, 4]]) {
        for (let i = 0; i < 150; i++) expect(sideSips(finish(newRace(rows, shuffle(newDeck()), undefined, { sides })))).toBe(bound(rows, sides));
      }
    });

    it('with any surprises, each side card gives out at most once: never more than the classic race of the same deal', () => {
      for (const [rows, sides] of [[5, 5], [8, 8], [12, 12], [10, 4]]) {
        for (const effect of [undefined, ...EFFECTS] as const) {
          for (let i = 0; i < 60; i++) {
            const deck = shuffle(newDeck());
            const classic = finish(newRace(rows, deck, undefined, { sides }));
            const m = finish(mystery(rows, sides, deck, effect));
            const opened = m.log.flatMap((s) => (s.kind === 'side' ? [s.row] : []));
            expect(new Set(opened).size).toBe(opened.length);
            expect(sideSips(m)).toBeLessThanOrEqual(bound(rows, sides));
            expect(sideSips(m)).toBeLessThanOrEqual(sideSips(classic));
          }
        }
      }
    });

    it('a surprise never sends sips anywhere: the stakes are settled the same way in both races', () => {
      const deck = shuffle(newDeck());
      const m = finish(mystery(6, 6, deck, 'boost'));
      const stake = 3;
      for (const bet of ['hearts', 'diamonds', 'spades', 'clubs'] as const) {
        const own = m.log.reduce((n, s) => n + (s.kind === 'side' && s.by === bet ? sipsForRow(s.row) : 0), 0);
        expect(racePoints(m, bet, stake)).toBe((m.winner === bet ? winnings(stake) : -stake) + own);
      }
    });
  });
});
