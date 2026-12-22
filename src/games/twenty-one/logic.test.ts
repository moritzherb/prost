import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import type { Seat } from '../hands/seats';
import { apply, newGame, TARGET, total, viewFor, type Game } from './logic';

const seats: Seat[] = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), avatar: '', color: '' }));
const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });

/** A round with chosen hands and a chosen deck (the deck is dealt from its end). */
function rigged(hands: Card[][], deck: Card[], dealer = 0): Game {
  const g = newGame(seats, dealer);
  return { ...g, hands, deck, status: seats.map(() => 'play'), turn: (dealer + 1) % seats.length, winners: null, champions: null };
}

describe('21', () => {
  it('counts J, Q and K as 10, and an Ace as 11 unless that goes over 21', () => {
    expect(total([c(14), c(13)])).toBe(21);
    expect(total([c(14), c(9), c(5)])).toBe(15);
    expect(total([c(14), c(14)])).toBe(12);
    expect(total([c(11), c(12), c(2)])).toBe(22);
  });

  it('deals two cards each, and the player left of the dealer moves first', () => {
    const g = newGame(seats, 2);
    expect(g.hands.every((h) => h.length === 2)).toBe(true);
    expect(g.deck).toHaveLength(52 - 8);
    expect(g.turn).toBe(3);
  });

  it('only the player whose turn it is may move', () => {
    const g = rigged([[c(10), c(7)], [c(10), c(2)], [c(9), c(9)], [c(8), c(8)]], [c(3)]);
    expect(apply(g, { k: 'hit' }, 'c', false)).toBeNull();
    expect(apply(g, { k: 'stay' }, 'x', false)).toBeNull();
    expect(apply(g, { k: 'hit' }, 'b', false)!.hands[1]).toHaveLength(3);
  });

  it('a player over 21 is bust; the dealer then hits to 17 and the best total wins', () => {
    // Dealer a: 10 + 6, draws 2 → 18. b hits a K → bust. c stays on 19. d folds.
    let g = rigged([[c(10), c(6)], [c(10), c(5)], [c(10), c(9)], [c(8), c(8)]], [c(2), c(13)]);
    g = apply(g, { k: 'hit' }, 'b', false)!;
    expect(g.status[1]).toBe('bust');
    expect(g.turn).toBe(2);
    g = apply(g, { k: 'stay' }, 'c', false)!;
    g = apply(g, { k: 'fold' }, 'd', false)!;
    expect(g.turn).toBe(-1);
    expect(total(g.hands[0])).toBe(18);
    expect(g.winners).toEqual([2]);
    expect(g.wins).toEqual([0, 0, 1, 0]);
  });

  it('ties all win; with everyone else out the dealer wins unless bust', () => {
    let g = rigged([[c(10), c(9)], [c(10), c(9)], [c(10), c(9, 'hearts')], [c(2), c(3)]], []);
    g = apply(g, { k: 'stay' }, 'b', false)!;
    g = apply(g, { k: 'stay' }, 'c', false)!;
    g = apply(g, { k: 'fold' }, 'd', false)!;
    expect(g.winners).toEqual([0, 1, 2]);

    let h = rigged([[c(10), c(7)], [c(2), c(3)], [c(2), c(4)], [c(2), c(5)]], []);
    for (const id of ['b', 'c', 'd']) h = apply(h, { k: 'fold' }, id, false)!;
    expect(h.winners).toEqual([0]);

    let k = rigged([[c(10), c(6)], [c(2), c(3)], [c(2), c(4)], [c(2), c(5)]], [c(13)]);
    for (const id of ['b', 'c', 'd']) k = apply(k, { k: 'fold' }, id, false)!;
    expect(k.status[0]).toBe('bust');
    expect(k.winners).toEqual([]);
  });

  it('moves the dealer one seat every round, and ends at five round wins', () => {
    let g = rigged([[c(10), c(9)], [c(2), c(3)], [c(2), c(4)], [c(2), c(5)]], []);
    g = { ...g, wins: [TARGET - 1, 0, 0, 0] };
    for (const id of ['b', 'c', 'd']) g = apply(g, { k: 'fold' }, id, false)!;
    expect(g.champions).toEqual([0]);
    expect(apply(g, { k: 'next' }, 'b', false)).toBeNull();
    const again = apply(g, { k: 'again' }, 'a', true)!;
    expect(again.wins).toEqual([0, 0, 0, 0]);
    expect(again.dealer).toBe(1);

    let r = rigged([[c(10), c(9)], [c(2), c(3)], [c(2), c(4)], [c(2), c(5)]], []);
    for (const id of ['b', 'c', 'd']) r = apply(r, { k: 'fold' }, id, false)!;
    const next = apply(r, { k: 'next' }, 'c', false)!;
    expect(next.dealer).toBe(1);
    expect(next.round).toBe(2);
  });

  it('only the host starts a game, with 3 to 7 players', () => {
    expect(apply(null, { k: 'start', seats }, 'a', false)).toBeNull();
    expect(apply(null, { k: 'start', seats: seats.slice(0, 2) }, 'a', true)).toBeNull();
    expect(apply(null, { k: 'start', seats }, 'a', true)!.seats).toHaveLength(4);
  });

  it('a phone never gets another player’s cards or the deck while the round is on', () => {
    const g = newGame(seats);
    for (const s of seats) {
      const v = viewFor(g, s.id)!;
      const json = JSON.stringify(v);
      g.hands.forEach((h, i) => {
        if (s.id === seats[i].id) return;
        // Every card the phone sees is either its own or not in this hand.
        for (const card of h) if (!v.hand.some((x) => x.value === card.value && x.suit === card.suit)) expect(json).not.toContain(JSON.stringify(card));
      });
      for (const card of g.deck) if (!v.hand.some((x) => x.value === card.value && x.suit === card.suit)) expect(json).not.toContain(JSON.stringify(card));
      expect(v.shown).toBeNull();
    }
    expect(viewFor(g, 'watcher')!.hand).toEqual([]);
  });
});
