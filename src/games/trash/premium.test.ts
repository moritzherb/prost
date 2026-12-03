import { describe, expect, it } from 'vitest';
import { newDeck, type Card } from '../../lib/cards';
import { newGame, nextRound, place, swapsJack, toss, usable, type Game, type TrashRules } from './logic';
import { allowedTrash, CLASSIC_TRASH, cleanTrash } from './premium';

const c = (value: number, suit: Card['suit'] = 'spades'): Card => ({ value, suit });

function holding(rules: TrashRules | undefined, hand: Card, slots: Card[], up: number[] = [], other?: { card: Card; up: boolean }[]): Game {
  const g = newGame(1, newDeck());
  return { ...g, ...(rules ? { rules } : {}), turn: 0, hand, phase: 'place', sides: [slots.map((card, i) => ({ card, up: up.includes(i) })), other ?? g.sides[1]], sizes: [slots.length, 10] };
}
const ten = () => [c(9), c(12), c(5), c(2), c(6), c(7), c(8), c(10), c(13), c(13, 'hearts')];

describe('Trash custom rules', () => {
  it('the starting setup: fewer slots each', () => {
    const g = newGame(1, newDeck(), { ...CLASSIC_TRASH, start: 6 });
    expect(g.sides[0]).toHaveLength(6);
    expect(g.sizes).toEqual([6, 6]);
  });

  it('Jacks can be dead cards, or wild but stay where they are put', () => {
    const dead = holding({ ...CLASSIC_TRASH, jack: 'dead' }, c(11), ten());
    expect(usable(dead, 0, c(11))).toBe(false);
    const keep = holding({ ...CLASSIC_TRASH, jack: 'keep' }, c(3), [c(11), c(5), c(11, 'hearts')], [2]);
    expect(swapsJack(keep, 0, c(3))).toBe(false);
    expect(swapsJack({ ...keep, rules: CLASSIC_TRASH }, 0, c(3))).toBe(true);
  });

  it('Kings can be wild too', () => {
    const g = holding({ ...CLASSIC_TRASH, kings: 'wild' }, c(13), ten());
    expect(usable(g, 0, c(13))).toBe(true);
    expect(place(g, 4).sides[0][4]).toEqual({ card: c(13), up: true });
    expect(usable(holding(undefined, c(13), ten()), 0, c(13))).toBe(false);
  });

  it('Speed Trash: a round won costs two slots', () => {
    const won: Game = { ...newGame(1, newDeck(), { ...CLASSIC_TRASH, mode: 'speed' }), phase: 'round-over', winner: 0 };
    expect(nextRound(won).sizes).toEqual([8, 10]);
    expect(nextRound({ ...won, sizes: [2, 10] }).sizes).toEqual([1, 10]);
  });

  it('Chaos Trash: a tossed Queen turns the other side’s highest face-up card back down', () => {
    const other = [c(1 + 13), c(2), c(3)].map((card, i) => ({ card, up: i < 2 }));
    const g = toss(holding({ ...CLASSIC_TRASH, mode: 'chaos' }, c(12), ten(), [], other));
    expect(g.sides[1].map((s) => s.up)).toEqual([true, false, false]);
    expect(toss(holding(undefined, c(12), ten(), [], other)).sides[1].map((s) => s.up)).toEqual([true, true, false]);
  });

  it('only real values; without Premium the classic game', () => {
    expect(cleanTrash({ start: 99, jack: 'x', kings: 'wild', mode: 'speed' })).toEqual({ ...CLASSIC_TRASH, start: 10, kings: 'wild', mode: 'speed' });
    expect(cleanTrash({ start: null })).toEqual(CLASSIC_TRASH);
    const custom = { start: 5, jack: 'dead', kings: 'wild', mode: 'chaos' };
    expect(allowedTrash(custom, () => false)).toEqual(CLASSIC_TRASH);
    expect(allowedTrash(custom, (id) => id === 'trash.rules')).toEqual({ ...custom, start: 10, mode: 'classic' });
    expect(allowedTrash(custom, (id) => id === 'trash.setup')).toEqual({ ...CLASSIC_TRASH, start: 5 });
    expect(allowedTrash(custom, () => true)).toEqual(custom);
  });
});
