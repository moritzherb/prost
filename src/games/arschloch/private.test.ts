import { describe, expect, it } from 'vitest';
import { hostStep } from '../../net/hosted';
import { BLANK, tableHosted } from '../../net/table';
import { draw, newGame, play } from './logic';
import { TABLE } from './Arschloch';

const seats = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#000' }));
const game = tableHosted(TABLE);
const start = () => ({ g: newGame(3, 0), seats, slots: [] });
const has = (sent: string, c: { value: number; suit: string }) => sent.includes(JSON.stringify(c));

describe('Fool (Arschloch): private cards', () => {
  it('the circle and the pile go out face down; only your own hand face up', () => {
    let g = newGame(3, 0);
    g = draw(g, 0, 5);
    const mine = g.hands[0][0];
    g = play(g, 0, mine, 7);
    g = draw(g, 1, 9);
    const s = { g, seats, slots: [] };
    for (const [me, seat] of seats.entries()) {
      const v = game.viewFor(s, seat.id).g!;
      expect(v.ring.every((c) => c === null || c === BLANK)).toBe(true);
      expect(v.ring.filter(Boolean)).toHaveLength(g.ring.filter(Boolean).length);
      expect(v.pile.every((p) => p.card === BLANK)).toBe(true);
      expect(v.pile[0].claim).toBe(7);
      const sent = JSON.stringify(v);
      // The played card is on the pile face down: nobody is sent it (not even who played it).
      expect(has(sent, mine)).toBe(false);
      for (const c of g.ring) if (c) expect(has(sent, c)).toBe(false);
      for (const [i, h] of g.hands.entries()) for (const c of h) expect(has(sent, c)).toBe(i === me);
    }
  });

  it('a phone draws and plays only for its own seat', () => {
    const box = { s: start(), v: 0 };
    expect(hostStep(game, box, { k: 'move', m: { k: 'draw', slot: 0 } }, 'b', false)).toBeNull();
    expect(hostStep(game, box, { k: 'move', m: { k: 'draw', slot: 0 } }, 'nobody', false)).toBeNull();
    const ok = hostStep(game, box, { k: 'move', m: { k: 'draw', slot: 0 } }, 'a', false);
    expect(ok?.s?.g?.hands[0]).toHaveLength(1);
    // Seat b can't play the card seat a holds.
    const card = ok!.s!.g!.hands[0][0];
    expect(hostStep(game, ok!, { k: 'move', m: { k: 'play', card, claim: 7 } }, 'b', false)).toBeNull();
  });

  it('at the end everyone sees the Fool’s losing cards, nothing else of that hand', () => {
    const g = newGame(3, 0);
    const jacks = (['hearts', 'diamonds', 'spades', 'clubs'] as const).map((suit) => ({ value: 11, suit }));
    const ace = { value: 14, suit: 'hearts' as const };
    const over = { ...g, phase: 'over' as const, loser: 2, hands: [[], [], [...jacks, ace]] };
    const v = game.viewFor({ g: over, seats, slots: [] }, 'a').g!;
    expect(v.hands[2].filter((c) => c !== BLANK)).toEqual(jacks);
    expect(has(JSON.stringify(v), ace)).toBe(false);
  });
});
