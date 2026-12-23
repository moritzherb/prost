import { describe, expect, it } from 'vitest';
import { hostStep } from '../../net/hosted';
import { tableHosted } from '../../net/table';
import { bid, forbiddenBid, newGame } from './logic';
import { TABLE } from './Fantasy';

const seats = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#000' }));
const start = () => ({ g: newGame(4, false), seats });
const game = tableHosted(TABLE);
const real = (c: { id: number }) => c.id >= 0;

describe('Spellbound: private hands', () => {
  it('each phone gets its own hand and only a count of the others', () => {
    // Round 3 (three cards each), so a hand is more than one card.
    let s = start();
    s = { ...s, g: { ...s.g, hands: s.g.hands.map((h, i) => [...h, { id: 100 + i * 2, kind: 'archmage' as const }, { id: 101 + i * 2, kind: 'fool' as const }]) } };
    for (const [me, seat] of seats.entries()) {
      const v = game.viewFor(s, seat.id).g!;
      expect(v.hands[me]).toEqual(s.g.hands[me]);
      v.hands.forEach((h, i) => {
        expect(h).toHaveLength(s.g.hands[i].length);
        if (i !== me) expect(h.some(real)).toBe(false);
      });
      // No id of another hand anywhere in what this phone is sent (ids name the cards).
      const ids = new Set(JSON.stringify(v).match(/"id":\d+/g));
      for (const [i, h] of s.g.hands.entries()) if (i !== me) for (const c of h) expect(ids.has(`"id":${c.id}`)).toBe(c.id === s.g.turned?.id);
    }
  });

  it('a watcher (no seat) sees no hand at all', () => {
    const v = game.viewFor(start(), 'someone-else').g!;
    expect(v.hands.flat().some(real)).toBe(false);
  });

  it('a phone moves only for its own seat, with its own cards', () => {
    const s = start();
    const turn = s.g.turn;
    const other = seats[(turn + 1) % 4].id;
    const box = { s, v: 0 };
    if (s.g.phase === 'bidding') {
      // Someone else bids for the seat on turn: their own seat isn't on turn, dropped.
      expect(hostStep(game, box, { k: 'move', m: { k: 'bid', n: 0 } }, other, false)).toBeNull();
      expect(hostStep(game, box, { k: 'move', m: { k: 'bid', n: 0 } }, seats[turn].id, false)?.s?.g?.bids[turn]).toBe(0);
    }
    // Everyone bid: the seat on turn can't play a card it doesn't hold.
    let g = s.g.phase === 'trump' ? { ...s.g, trump: 'fire' as const, phase: 'bidding' as const, turn: (s.g.dealer + 1) % 4 } : s.g;
    for (let k = 0; k < 4 && g.phase === 'bidding'; k++) g = bid(g, g.turn, forbiddenBid(g) === 0 ? 1 : 0);
    expect(g.phase).toBe('playing');
    const box2 = { s: { ...s, g }, v: 0 };
    const notMine = g.hands[(g.turn + 1) % 4][0];
    expect(hostStep(game, box2, { k: 'move', m: { k: 'play', id: notMine.id } }, seats[g.turn].id, false)).toBeNull();
    const ok = hostStep(game, box2, { k: 'move', m: { k: 'play', id: g.hands[g.turn][0].id } }, seats[g.turn].id, false);
    expect(ok?.s?.g?.hands[g.turn]).toHaveLength(0);
  });

  it('only the trick’s winner takes it, and a guest can’t replace the state', () => {
    const s = start();
    const box = { s: { ...s, g: { ...s.g, taking: 2 } }, v: 0 };
    expect(hostStep(game, box, { k: 'move', m: { k: 'take' } }, 'b', false)).toBeNull();
    expect(hostStep(game, box, { k: 'move', m: { k: 'take' } }, 'c', false)?.s?.g?.taking).toBeNull();
    expect(hostStep(game, box, { k: 'host', f: () => ({ g: null, seats: [] }) } as never, 'b', false)).toBeNull();
    expect(hostStep(game, box, { k: 'move', m: { k: 'trump', f: 'gold' } } as never, 'a', false)).toBeNull();
    expect(hostStep(game, box, null as never, 'b', false)).toBeNull();
  });
});
