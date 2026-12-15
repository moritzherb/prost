import { describe, expect, it } from 'vitest';
import { hostStep } from '../../net/hosted';
import { BLANK, tableHosted } from '../../net/table';
import { newGame } from './logic';
import { TABLE } from './President';

const seats = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#000' }));
const start = () => ({ g: newGame(4), seats });
const game = tableHosted(TABLE);

describe('President: private hands', () => {
  it('each phone gets its own hand and only a count of the others', () => {
    const s = start();
    for (const [me, seat] of seats.entries()) {
      const v = game.viewFor(s, seat.id).g!;
      expect(v.hands[me]).toEqual(s.g.hands[me]);
      v.hands.forEach((h, i) => {
        expect(h).toHaveLength(s.g.hands[i].length);
        if (i !== me) expect(h.every((c) => c === BLANK)).toBe(true);
      });
      // Nothing of another hand anywhere in what this phone is sent.
      const sent = JSON.stringify(v);
      for (const [i, h] of s.g.hands.entries()) if (i !== me) expect(h.some((c) => sent.includes(JSON.stringify(c)))).toBe(false);
    }
  });

  it('a watcher (no seat) sees no hand at all', () => {
    const v = game.viewFor(start(), 'someone-else').g!;
    expect(v.hands.flat().every((c) => c === BLANK)).toBe(true);
  });

  it('the cards from the exchange are shown only to who got them', () => {
    const s = start();
    const got = [[{ value: 14, suit: 'hearts' as const }], [], [], []];
    const v = game.viewFor({ ...s, g: { ...s.g, got } }, 'b').g!;
    expect(v.got[0]).toEqual([BLANK]);
  });

  it('a phone moves only for its own seat, with its own cards', () => {
    const s = start();
    const box = { s, v: 0 };
    const turn = s.g.turn;
    const other = seats[(turn + 1) % 4].id;
    // Someone else plays the card of the seat on turn: dropped.
    expect(hostStep(game, box, { k: 'move', m: { k: 'play', cards: [s.g.hands[turn][0]] } }, other, false)).toBeNull();
    // The seat on turn plays a card it doesn't hold: dropped.
    const notMine = s.g.hands[(turn + 1) % 4][0];
    expect(hostStep(game, box, { k: 'move', m: { k: 'play', cards: [notMine] } }, seats[turn].id, false)).toBeNull();
    // Its own card: made.
    const ok = hostStep(game, box, { k: 'move', m: { k: 'play', cards: [s.g.hands[turn][0]] } }, seats[turn].id, false);
    expect(ok?.s?.g?.hands[turn]).toHaveLength(s.g.hands[turn].length - 1);
  });

  it('a guest can’t replace the state, and garbage is dropped', () => {
    const box = { s: start(), v: 0 };
    const evil = { k: 'host', f: () => ({ g: null, seats: [] }) } as never;
    expect(hostStep(game, box, evil, 'b', false)).toBeNull();
    expect(hostStep(game, box, { k: 'move', m: { k: 'play', cards: 'x' } } as never, 'b', false)).toBeNull();
    expect(hostStep(game, box, null as never, 'b', false)).toBeNull();
  });
});
