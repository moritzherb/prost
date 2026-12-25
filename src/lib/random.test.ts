import { describe, expect, it } from 'vitest';
import { draw } from './random';

describe('drawing a card', () => {
  it('brings any card still in the deck, each as often as the others, and leaves the rest', () => {
    const deck = ['a', 'b', 'c', 'd'];
    const count = new Map<string, number>();
    for (let i = 0; i < 8000; i++) {
      const [card, rest] = draw(deck);
      expect([card, ...rest].sort()).toEqual(deck);
      count.set(card, (count.get(card) ?? 0) + 1);
    }
    // 2000 each, give or take: more than 200 off would be a one in ten million fluke.
    for (const c of deck) expect(Math.abs(count.get(c)! - 2000)).toBeLessThan(200);
  });
});
