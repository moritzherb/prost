import { describe, expect, it } from 'vitest';
import { applyMove, COLS, DECK, END_AT, isDry, newGame, nextRound, points, SPOTS, winners, type Beach, type Game } from './logic';

const up = (n: number) => ({ n, up: true });
const down = (n: number) => ({ n, up: false });
/** A beach written as its three rows: a number lies open, `[n]` face down, null is washed away. */
const beach = (...rows: (number | [number] | null)[][]): Beach => rows.flat().map((x) => (x == null ? null : Array.isArray(x) ? down(x[0]) : up(x)));
const wet = beach([1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, [12]]);
const table = (over: Partial<Game> = {}): Game => ({ ...newGame(2), beaches: [wet, wet], stock: [3, 4, 5], pile: [6], phase: 'draw', turn: 0, ...over });
const down12 = beach([[1], [2], [3], [4]], [[5], [6], [7], [8]], [[9], [10], [11], [12]]);

describe('Low Tide', () => {
  it('has a deck of 140: water 1 to 12, dry sand, shells and pearls', () => {
    const count = (n: number) => DECK.filter((x) => x === n).length;
    expect(DECK).toHaveLength(140);
    expect([count(-2), count(-1), count(0), count(1), count(12)]).toEqual([8, 10, 14, 9, 9]);
  });

  it('deals twelve cards face down to everyone, one face up onto the pile, and loses none, for 2 to 8 players', () => {
    for (let n = 2; n <= 8; n++) {
      const g = newGame(n);
      expect(g.beaches).toHaveLength(n);
      for (const b of g.beaches) expect(b.filter((s) => s && !s.up)).toHaveLength(SPOTS);
      expect(g.pile).toHaveLength(1);
      expect([...g.beaches.flat().map((s) => s!.n), ...g.stock, ...g.pile].sort()).toEqual([...DECK].sort());
    }
  });

  it('everyone turns two of their own cards, in any order; the wettest two start', () => {
    let g: Game = { ...newGame(3), beaches: [down12, down12, down12] };
    const turn = (who: number, at: number) => (g = applyMove(g, { k: 'turn', at }, who));
    turn(2, 11);
    turn(0, 0);
    expect(g.phase).toBe('peek');
    turn(0, 1);
    // A third one is not allowed, nor the same one twice.
    const before = g;
    expect(turn(0, 2)).toBe(before);
    expect(turn(2, 11)).toBe(before);
    turn(1, 11);
    turn(1, 10);
    turn(2, 9);
    // 1 + 2, 12 + 11, 12 + 10
    expect([g.phase, g.turn]).toEqual(['draw', 1]);
  });

  it('the drawn card swapped in: what lay there goes on the pile, and the next one is on', () => {
    const g = applyMove(applyMove(table(), { k: 'draw' }, 0), { k: 'swap', at: 9 }, 0);
    expect(g.beaches[0][9]).toEqual(up(3));
    expect(g.pile).toEqual([6, 10]);
    expect([g.hand, g.phase, g.turn]).toEqual([null, 'draw', 1]);
  });

  it('the drawn card put away: one face-down card has to be turned', () => {
    const start = table({ beaches: [beach([[1], 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, [12]]), wet] });
    const put = applyMove(applyMove(start, { k: 'draw' }, 0), { k: 'toss' }, 0);
    expect([put.phase, put.turn, put.pile]).toEqual(['turn', 0, [6, 3]]);
    expect(applyMove(put, { k: 'turn', at: 1 }, 0)).toBe(put);
    expect(applyMove(put, { k: 'draw' }, 0)).toBe(put);
    const g = applyMove(put, { k: 'turn', at: 0 }, 0);
    expect(g.beaches[0][0]).toEqual(up(1));
    expect([g.phase, g.turn]).toEqual(['draw', 1]);
  });

  it('the top of the pile has to go into the beach, it can’t be put back', () => {
    const took = applyMove(table(), { k: 'take' }, 0);
    expect([took.hand, took.pile, took.phase]).toEqual([6, [], 'place']);
    expect(applyMove(took, { k: 'toss' }, 0)).toBe(took);
    expect(applyMove(took, { k: 'swap', at: 11 }, 0).beaches[0][11]).toEqual(up(6));
  });

  it('three the same in a column are washed away onto the pile, on top of the card swapped out', () => {
    const start = table({ beaches: [beach([3, 2, [3], 4], [9, 6, 7, 8], [3, 10, 11, [12]]), wet] });
    const g = applyMove(applyMove(start, { k: 'draw' }, 0), { k: 'swap', at: COLS }, 0);
    expect([0, 4, 8].map((i) => g.beaches[0][i])).toEqual([null, null, null]);
    expect(g.pile).toEqual([6, 9, 3, 3, 3]);
    expect(g.did?.gone).toEqual([{ who: 0, col: 0, n: 3 }]);
    // Nothing lies there any more: no swapping, no turning.
    const next = { ...g, turn: 0, phase: 'place' as const, hand: 1 };
    expect(applyMove(next, { k: 'swap', at: 0 }, 0)).toBe(next);
  });

  it('a card turned over washes its column away too, but never while one of the three is face down', () => {
    const start = table({ phase: 'turn', beaches: [beach([[3], 7, [4], 4], [3, 7, 7, 8], [3, [7], 11, [12]]), wet] });
    const g = applyMove(start, { k: 'turn', at: 0 }, 0);
    expect([g.beaches[0][0], g.beaches[0][1]]).toEqual([null, up(7)]);
  });

  it('after someone’s last card everyone else has one more turn, then all is turned and counted', () => {
    const hidden = beach([5, 5, 5, 5], [6, 6, 6, 6], [[1], [1], [1], [1]]);
    let g = table({ beaches: [beach([1, 2, 3, 4], [5, 6, 7, 8], [3, 4, 5, [12]]), hidden, hidden], stock: [0, 0, 0, 9, 9], totals: [0, 0, 0] });
    g = applyMove(applyMove(g, { k: 'draw' }, 0), { k: 'swap', at: 11 }, 0);
    expect([g.closer, g.turn, g.phase]).toEqual([0, 1, 'draw']);
    for (const who of [1, 2]) g = applyMove(applyMove(g, { k: 'draw' }, who), { k: 'swap', at: 0 }, who);
    expect(g.phase).toBe('round-over');
    expect(g.beaches.flat().every((s) => !s || s.up)).toBe(true);
    // 48 for the closer, doubled: 43 is drier.
    expect(g.scored).toEqual({ points: [96, 43, 43], doubled: true });
  });

  it('a column that comes up the same at the end is washed away before counting', () => {
    const g = applyMove(table({ closer: 1, phase: 'turn', beaches: [beach([[8], [8], 1, 1], [8, 8, 2, 2], [8, [8], 3, 3]), beach([0, 0, 0, 1], [1, 1, 1, 0], [0, 0, 0, 1])] }), { k: 'turn', at: 0 }, 0);
    expect(g.scored!.points[0]).toBe(12);
    expect(g.did?.gone?.map((x) => x.col)).toEqual([0, 1]);
  });

  it('doubles the closer only when somebody is as dry or drier, and never what’s below zero', () => {
    const one = (n: number) => beach([n, null, null, null], [null, null, null, null], [null, null, null, null]);
    const close = (closer: number, a: number, b: number) =>
      applyMove(table({ closer, turn: 1 - closer, phase: 'place', hand: closer ? a : b, beaches: closer ? [one(9), one(b)] : [one(a), one(9)] }), { k: 'swap', at: 0 }, 1 - closer).scored;
    expect(close(0, 4, 7)).toEqual({ points: [4, 7], doubled: false });
    expect(close(0, 7, 7)).toEqual({ points: [14, 7], doubled: true });
    expect(close(1, 2, 7)).toEqual({ points: [2, 14], doubled: true });
    expect(close(0, -1, -2)).toEqual({ points: [-1, -2], doubled: false });
    expect(close(0, 0, 0)).toEqual({ points: [0, 0], doubled: false });
  });

  it('the one who closed starts the next round, with the points kept', () => {
    const over = table({ phase: 'round-over', closer: 1, totals: [30, 12], round: 2, scored: { points: [1, 2], doubled: false } });
    let g = nextRound(over);
    expect([g.phase, g.round, g.totals, g.closer, g.scored]).toEqual(['peek', 3, [30, 12], null, null]);
    for (const who of [0, 1]) for (const at of [0, 1]) g = applyMove(g, { k: 'turn', at }, who);
    expect(g.turn).toBe(1);
  });

  it('ends once somebody has 100: the driest wins, a tie is shared', () => {
    const done = (totals: number[]) => applyMove(table({ closer: 1, phase: 'turn', totals }), { k: 'turn', at: 11 }, 0);
    expect(done([0, END_AT - 200]).phase).toBe('round-over');
    const g = done([30, 0]);
    // 78 each; the closer's are doubled.
    expect([g.phase, g.totals]).toEqual(['game-over', [108, 156]]);
    expect(winners(g)).toEqual([0]);
    expect(winners({ ...g, totals: [104, 104, 120] })).toEqual([0, 1]);
    expect(nextRound(g)).toBe(g);
  });

  it('an empty stock is refilled from the pile, all but its top card', () => {
    const g = applyMove(table({ stock: [], pile: [1, 2, 3, 6] }), { k: 'draw' }, 0);
    expect(g.pile).toEqual([6]);
    expect([g.hand, ...g.stock].sort()).toEqual([1, 2, 3]);
  });

  it('drops moves out of turn, out of phase and made-up ones', () => {
    const g = table();
    const bad: unknown[] = [{ k: 'swap', at: 0 }, { k: 'toss' }, { k: 'turn', at: 11 }, { k: 'x' }, null, 7, {}];
    for (const m of bad) expect(applyMove(g, m as never, 0)).toBe(g);
    expect(applyMove(g, { k: 'draw' }, 1)).toBe(g);
    expect(applyMove(g, { k: 'draw' }, -1)).toBe(g);
    const placing = applyMove(g, { k: 'draw' }, 0);
    for (const at of [-1, 12, 1.5, '0', undefined, null]) expect(applyMove(placing, { k: 'swap', at } as never, 0)).toBe(placing);
    const peek = newGame(2);
    for (const at of [-1, 12, 1.5, '0', undefined]) expect(applyMove(peek, { k: 'turn', at } as never, 0)).toBe(peek);
  });

  it('a hundred whole games played at random end and never lose a card', () => {
    for (let k = 0; k < 100; k++) {
      let g = newGame(2 + (k % 7));
      for (let step = 0; g.phase !== 'game-over'; step++) {
        expect(step).toBeLessThan(20000);
        if (g.phase === 'round-over') {
          g = nextRound(g);
          continue;
        }
        const who = g.turn;
        const at = Math.floor(Math.random() * SPOTS);
        const before = g;
        const moves = g.phase === 'draw' ? [{ k: 'draw' as const }, { k: 'take' as const }] : g.phase === 'place' ? [{ k: 'swap' as const, at }, { k: 'toss' as const }] : [{ k: 'turn' as const, at }];
        g = applyMove(g, moves[Math.floor(Math.random() * moves.length)], who);
        if (g === before) continue;
        const cards = g.beaches.flat().filter((s) => s).length + g.stock.length + g.pile.length + (g.hand == null ? 0 : 1);
        expect(cards).toBe(DECK.length);
        // Nobody is ever on without a card to turn.
        if (g.phase === 'draw') expect(isDry(g.beaches[g.turn])).toBe(false);
      }
      expect(Math.max(...g.totals)).toBeGreaterThanOrEqual(END_AT);
      expect(winners(g).length).toBeGreaterThan(0);
    }
  });

  it('counts only what lies open for everyone to see', () => {
    expect(points(beach([5, [9], null, -2], [0, 0, null, 1], [1, 1, null, 1]))).toBe(7);
  });
});
