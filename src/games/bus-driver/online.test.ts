import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import type { Player } from '../../state/AppState';
import { guestMove, layCard, revealNext, startPyrOnline, type BusShared, type PyrOnline } from './online-logic';

const c = (value: number, suit: Card['suit'] = 'hearts'): Card => ({ value, suit }) as Card;
const p = (id: string): Player => ({ id, name: id, avatar: '🙂', color: '#fff' });
const main = { seats: [{ player: p('host'), hand: [c(5), c(9)] }, { player: p('ana'), hand: [c(5, 'spades'), c(2)] }, { player: p('ben'), hand: [c(7)] }], driver: null as Player | null };
// The pyramid's cards, bottom row first: a 5, a 9, then the rest.
const deck = [c(5, 'clubs'), c(9, 'clubs'), c(3), c(4), c(6), c(8), c(10), c(11), c(12), c(13), c(14), c(2, 'clubs'), c(3, 'clubs'), c(4, 'clubs'), c(6, 'clubs')];
const pyr = () => startPyrOnline(main.seats.map((x) => x.hand), deck, 5, 'normal');
const shared = (g: PyrOnline | null, extra: Partial<BusShared> = {}): BusShared => ({ main, pyr: g, ride: null, ...extra });

describe('the pyramid on several phones', () => {
  it('turns one card per tap of the host: a second tap on the same card does nothing', () => {
    const g = pyr();
    const one = revealNext(g, 0)!;
    expect(one.flips).toBe(1);
    expect(revealNext(one, 0)).toBeNull();
    expect(revealNext(one, 1)!.flips).toBe(2);
  });

  it('lets a player lay only a card of the same value, on the card turned last', () => {
    const g = pyr();
    // Nothing turned yet: nothing to lay on.
    expect(layCard(g, 0, 0)).toBeNull();
    const one = revealNext(g, 0)!; // a 5, bottom row: 1 sip
    expect(layCard(one, 0, 1)).toBeNull(); // the 9
    const laid = layCard(one, 0, 0)!;
    expect(laid.hands[0]).toEqual([c(9)]);
    expect(laid.laid[0][0]).toEqual([c(5)]);
    expect(laid.gave).toEqual([1, 0, 0]);
    // Ana has a 5 too: both may lay on the same card.
    expect(layCard(laid, 1, 0)!.laid[0][1]).toEqual([c(5, 'spades')]);
    // The next card turned: the 5 can't be laid any more.
    const two = revealNext(layCard(one, 1, 0)!, 1)!;
    expect(layCard(two, 0, 0)).toBeNull();
    expect(layCard(two, 0, 1)!.hands[0]).toEqual([c(5)]);
  });

  it('stops every move once the host has shown who drives', () => {
    const one = { ...revealNext(pyr(), 0)!, over: true };
    expect(layCard(one, 0, 0)).toBeNull();
    expect(revealNext(one, 1)).toBeNull();
  });
});

describe('the host checks every guest move', () => {
  const turned = revealNext(pyr(), 0)!;

  it('takes a player laying their own matching card', () => {
    expect(guestMove(shared(turned), shared(layCard(turned, 1, 0)), 'ana')).toBe(true);
  });

  it('refuses a card laid for someone else, a wrong card, two cards at once or a card the host turned', () => {
    expect(guestMove(shared(turned), shared(layCard(turned, 0, 0)), 'ana')).toBe(false);
    expect(guestMove(shared(turned), shared({ ...turned, hands: [turned.hands[0], [c(2)], turned.hands[2]] }), 'ana')).toBe(false);
    const both = layCard(layCard(turned, 1, 0)!, 0, 0);
    expect(guestMove(shared(turned), shared(both), 'ana')).toBe(false);
    expect(guestMove(shared(turned), shared(revealNext(turned, 1)), 'ana')).toBe(false);
  });

  it('refuses moves from a phone that has no seat (joined later, watching)', () => {
    expect(guestMove(shared(turned), shared(layCard(turned, 1, 0)), 'late')).toBe(false);
  });

  it('refuses any change to part 1: only the host answers there', () => {
    const changed = { ...main, seats: main.seats.map((x, i) => (i === 1 ? { ...x, hand: [] } : x)) };
    expect(guestMove(shared(null), { main: changed, pyr: null, ride: null }, 'ana')).toBe(false);
    expect(guestMove({ main: null, pyr: null, ride: null }, shared(null), 'ana')).toBe(false);
  });

  it('lets only the driver tell how the ride goes, and not change the road or a finished ride', () => {
    const drove = { ...main, driver: p('ben') };
    const ride = { drive: { road: 'classic' as const, length: 'classic' as const }, day: null, progress: null, stats: null };
    const cur: BusShared = { main: drove, pyr: null, ride };
    const step = { ...ride, progress: { at: 1, total: 5, attempt: 1, drunk: 0, cards: [c(4)], outcome: 'correct' as const } };
    expect(guestMove(cur, { ...cur, ride: step }, 'ben')).toBe(true);
    expect(guestMove(cur, { ...cur, ride: step }, 'ana')).toBe(false);
    expect(guestMove(cur, { ...cur, ride: { ...step, drive: { road: 'diamond', length: 'classic' } } }, 'ben')).toBe(false);
    const done = { ...ride, stats: { attempt: 2, drunk: 3, drawn: 9 } };
    expect(guestMove(cur, { ...cur, ride: done }, 'ben')).toBe(true);
    expect(guestMove({ ...cur, ride: done }, { ...cur, ride: { ...done, stats: { attempt: 1, drunk: 0, drawn: 5 } } }, 'ben')).toBe(false);
  });
});
