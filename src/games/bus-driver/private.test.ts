import { describe, expect, it } from 'vitest';
import type { Card } from '../../lib/cards';
import type { Player } from '../../state/AppState';
import { hostTakes, restoreHidden } from '../../net/shared';
import { guestMove, hideBus, layCard, rebaseLay, revealNext, startPyrOnline, type BusShared, type RideRun } from './online-logic';
import { answerRide, startRide } from './ride';
import { startBoard } from './board';

const c = (value: number, suit: Card['suit'] = 'hearts'): Card => ({ value, suit }) as Card;
const p = (id: string): Player => ({ id, name: id, avatar: '🙂', color: '#fff' });
const partOneDeck = [c(13, 'clubs'), c(12, 'clubs'), c(11, 'clubs')];
const main = { seats: [{ player: p('host'), hand: [c(5), c(9)] }, { player: p('ana'), hand: [c(5, 'spades'), c(2)] }], driver: null as Player | null, deck: partOneDeck };
const deck = [c(5, 'clubs'), c(9, 'clubs'), c(3), c(4), c(6), c(8), c(10), c(11), c(12), c(13), c(14), c(2, 'clubs'), c(3, 'clubs'), c(4, 'clubs'), c(6, 'clubs')];
const turned = revealNext(startPyrOnline(main.seats.map((x) => x.hand), deck, 5, 'normal'), 0)!;
const shared = (extra: Partial<BusShared<typeof main>> = {}): BusShared<typeof main> => ({ main, pyr: turned, ride: null, ...extra });
const json = (x: unknown) => JSON.stringify(x);
// What the host makes of a guest's state made on the view it was sent (net/shared.ts).
const take = (real: BusShared<typeof main>, next: BusShared<typeof main>, from: string) =>
  hostTakes({ s: real, v: 1 }, { s: restoreHidden(real, hideBus(real, from), next) as BusShared<typeof main>, base: 1 }, from, new Map([[1, real]]), (n) => guestMove(real, n, from), rebaseLay);

describe('Bus Driver: hidden cards stay on the host', () => {
  it('no guest is sent part 1’s deck or a pyramid card before it is turned', () => {
    const v = hideBus(shared(), 'ana');
    expect(v.main!.deck).toHaveLength(partOneDeck.length);
    expect(v.main!.deck.every((x) => x.value === 0)).toBe(true);
    expect(v.pyr!.cards[0]).toEqual(turned.cards[0]);
    expect(v.pyr!.cards.slice(1).every((x) => x.value === 0)).toBe(true);
    const sent = json(v);
    for (const x of [...partOneDeck, ...turned.cards.slice(1)]) if (!json(turned.cards[0]).includes(json(x)) && !json(main.seats).includes(json(x))) expect(sent.includes(json(x))).toBe(false);
  });

  it('a card laid on the view is taken on the real state, hidden cards and all', () => {
    const real = shared();
    const view = hideBus(real, 'ana');
    const laid = { ...view, pyr: layCard(view.pyr!, 1, 0)! };
    const next = take(real, laid, 'ana');
    expect(next?.pyr?.hands[1]).toEqual([c(2)]);
    expect(next?.pyr?.cards).toEqual(turned.cards);
    expect(next?.main).toEqual(main);
  });

  it('a guest that rewrites a hidden card gets nothing', () => {
    const real = shared();
    const view = hideBus(real, 'ana');
    const forged = { ...view, pyr: { ...layCard(view.pyr!, 1, 0)!, cards: view.pyr!.cards.map((x, i) => (i === 1 ? c(5, 'diamonds') : x)) } };
    expect(take(real, forged, 'ana')).toBeNull();
    const deckForged = { ...view, main: { ...view.main!, deck: [c(2), c(2), c(2)] } };
    expect(take(real, deckForged, 'ana')).toBeNull();
  });

  it('the ride’s cards still face down go only to the driver', () => {
    const run: RideRun = { kind: 'classic', s: startRide(deck), decks: 0 };
    const ride = { drive: { road: 'classic' } as never, day: null, progress: null, run, stats: null };
    const real = shared({ main: { ...main, driver: p('ana') }, ride });
    expect(hideBus(real, 'ana').ride!.run).toEqual(run);
    const watcher = hideBus(real, 'host-2').ride!.run!;
    expect(watcher.s.deck.every((x) => x.value === 0)).toBe(true);
    // The driver's answer is taken on the real state.
    const step = answerRide(run.s, { q: 'color', color: 'red' }, 5).state;
    const next = { ...hideBus(real, 'ana'), ride: { ...ride, run: { ...run, s: step } } };
    expect(restoreHidden(real, hideBus(real, 'ana'), next)).toMatchObject({ main: real.main, pyr: real.pyr });
  });

  it('a board ride shows watchers only the cards turned up', () => {
    const b = startBoard('diamond', [...deck, ...deck]);
    const up = b.up.map((r, i) => r.map((_, j) => i === 0 && j === 0));
    const run: RideRun = { kind: 'board', s: { ...b, up } };
    const real = shared({ main: { ...main, driver: p('ana') }, ride: { drive: { road: 'board' } as never, day: null, progress: null, run, stats: null } });
    const v = hideBus(real, 'ben').ride!.run!;
    if (v.kind !== 'board') throw new Error('board');
    expect(v.s.cards[0][0]).toEqual(b.cards[0][0]);
    expect(v.s.cards.flat().slice(1).every((x) => x.value === 0)).toBe(true);
    expect(v.s.deck.every((x) => x.value === 0)).toBe(true);
  });
});

describe('restoreHidden', () => {
  it('puts back only what came back exactly as it was sent', () => {
    expect(restoreHidden({ a: [1, 2], b: 3 }, { a: [0, 0], b: 3 }, { a: [0, 0], b: 4 })).toEqual({ a: [1, 2], b: 4 });
    expect(restoreHidden({ a: [1, 2] }, { a: [0, 0] }, { a: [0, 9] })).toEqual({ a: [1, 9] });
    expect(restoreHidden({ a: [1, 2] }, { a: [0, 0] }, { a: [0] })).toEqual({ a: [0] });
  });
});
