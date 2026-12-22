import { describe, expect, it } from 'vitest';
import { hostStep } from '../../net/hosted';
import { tableHosted } from '../../net/table';
import { draw, newGame, playable } from './logic';
import { TABLE } from './ColorClash';

const seats = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), avatar: '🙂', color: '#000' }));
const game = tableHosted(TABLE);
const start = () => ({ g: newGame(3), seats });

describe('Color Clash: private hands', () => {
  it('each phone gets its own hand; the deck and other hands only as counts, no card ids', () => {
    const s = start();
    for (const [me, seat] of seats.entries()) {
      const v = game.viewFor(s, seat.id).g!;
      expect(v.hands[me]).toEqual(s.g.hands[me]);
      expect(v.deck).toHaveLength(s.g.deck.length);
      expect(v.deck.every((c) => c.id === -1 && c.color === null)).toBe(true);
      const hidden = new Set([...s.g.deck, ...s.g.hands.filter((_, i) => i !== me).flat()].map((c) => c.id));
      const sentIds = new Set([...v.deck, ...v.hands.flat(), ...v.discard].map((c) => c.id));
      for (const id of hidden) expect(sentIds.has(id)).toBe(false);
      v.hands.forEach((h, i) => expect(h).toHaveLength(s.g.hands[i].length));
    }
  });

  it('the id of a card just drawn goes only to who drew it', () => {
    let g = newGame(3);
    // Draw until someone holds a playable drawn card.
    for (let k = 0; k < 40 && g.drawn == null; k++) g = draw({ ...g, drawn: null }, g.turn);
    if (g.drawn == null) return;
    const s = { g, seats };
    expect(game.viewFor(s, seats[g.turn].id).g!.drawn).toBe(g.drawn);
    for (const [i, seat] of seats.entries()) if (i !== g.turn) expect(game.viewFor(s, seat.id).g!.drawn).toBe(-1);
  });

  it('a phone plays only its own cards, for its own seat', () => {
    const s = start();
    const box = { s, v: 0 };
    const up = s.g.turn;
    const other = (up + 1) % 3;
    const mine = s.g.hands[up].find((c) => playable(s.g, up, c) && c.color);
    const theirs = s.g.hands[other][0];
    expect(hostStep(game, box, { k: 'move', m: { k: 'play', id: theirs.id } }, seats[up].id, false)).toBeNull();
    if (mine) {
      expect(hostStep(game, box, { k: 'move', m: { k: 'play', id: mine.id } }, seats[other].id, false)).toBeNull();
      expect(hostStep(game, box, { k: 'move', m: { k: 'play', id: mine.id } }, seats[up].id, false)?.s?.g?.hands[up]).toHaveLength(s.g.hands[up].length - 1);
    }
    expect(hostStep(game, box, { k: 'move', m: { k: 'draw' } }, seats[other].id, false)).toBeNull();
  });
});
