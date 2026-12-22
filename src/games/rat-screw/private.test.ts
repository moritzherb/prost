import { describe, expect, it } from 'vitest';
import { hostStep } from '../../net/hosted';
import { tableHosted } from '../../net/table';
import { newGame, type Card } from './logic';
import { TABLE } from './RatScrew';

const seats = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#000' }));
const game = tableHosted(TABLE);
const c = (value: number): Card => ({ value, suit: 'hearts' });
const step = (box: { s: never; v: number } | { s: unknown; v: number }, m: unknown, from: string) => hostStep(game, box as never, { k: 'move', m } as never, from, false);

describe('ERS: face-down piles stay with the host', () => {
  it('no phone is sent a card of any face-down pile, not even its own', () => {
    const s = { g: newGame(3, false), seats, moves: 0, hist: [] };
    for (const seat of seats) {
      const v = game.viewFor(s, seat.id);
      const sent = JSON.stringify(v);
      for (const [i, p] of s.g.piles.entries()) {
        expect(v.g!.piles[i]).toHaveLength(p.length);
        for (const card of p) expect(sent.includes(JSON.stringify(card))).toBe(false);
      }
      expect('hist' in v).toBe(false);
    }
  });

  it('a phone plays only its own pile, on its own turn', () => {
    const s = { g: newGame(3, false), seats, moves: 0, hist: [] };
    const box = { s, v: 0 };
    const up = s.g.turn;
    expect(step(box, { k: 'play' }, seats[(up + 1) % 3].id)).toBeNull();
    expect(step(box, { k: 'play' }, seats[up].id)?.s).toBeTruthy();
  });

  it('two slaps at once: the first takes the pile, the late one is dropped (never a wrong slap)', () => {
    const g = { ...newGame(3, false), middle: [c(5), c(5)] };
    const box = { s: { g, seats, moves: 4, hist: [] }, v: 0 };
    const first = step(box, { k: 'slap', at: 4 }, 'a')!;
    expect(first.s!.g!.middle).toHaveLength(0);
    const piles = first.s!.g!.piles.map((p) => p.length);
    // b slapped the same double, a moment later.
    expect(step(first, { k: 'slap', at: 4 }, 'b')).toBeNull();
    expect(first.s!.g!.piles.map((p) => p.length)).toEqual(piles);
  });

  it('a wrong slap made a move ago is still wrong', () => {
    const base = newGame(3, false);
    const piles = base.piles.map((p, i) => (i === base.turn ? [c(2), ...p] : p));
    const g = { ...base, piles, middle: [c(5), c(9)] };
    const box = { s: { g, seats, moves: 4, hist: [] }, v: 0 };
    const played = step(box, { k: 'play' }, seats[g.turn].id)!;
    const slapper = seats.findIndex((_, i) => i !== g.turn);
    const before = played.s!.g!.piles[slapper].length;
    // 5, 9 and now 2: nothing to slap then or now. The late slap costs cards as any wrong one does.
    const late = step(played, { k: 'slap', at: 4 }, seats[slapper].id)!;
    expect(late.s!.g!.piles[slapper].length).toBeLessThan(before);
    expect(late.s!.g!.last?.k).toBe('wrong');
  });

  it('a slap from too long ago is dropped', () => {
    const g = { ...newGame(3, false), middle: [c(5), c(5)] };
    expect(step({ s: { g, seats, moves: 40, hist: [] }, v: 0 }, { k: 'slap', at: 3 }, 'a')).toBeNull();
  });
});
