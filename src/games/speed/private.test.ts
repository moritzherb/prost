import { describe, expect, it } from 'vitest';
import { isBlank } from '../../net/table';
import { markReady, newGame, newSpit, turnOver, type Game } from './logic';
import { apply, maskMatch, type Match } from './Speed';

const seat = (id: string) => ({ id, name: id, avatar: '🙂', color: '#000' });
const match = (game: Game): Match => ({ game, seats: [seat('a'), seat('b')], count: 0 });
const cardsIn = (g: Game) => [...g.sides.flatMap((s) => [...s.pile, ...s.hand]), ...g.stacks.flat()];

describe('Speed and Spit: what each phone is sent', () => {
  for (const [name, deal] of [['Speed', () => newGame()], ['Spit', () => newSpit()]] as const) {
    it(`${name}: your own hand; piles, side stacks and the other hand only as counts`, () => {
      const m = match(deal());
      for (const [me, id] of ['a', 'b'].entries()) {
        const v = maskMatch(m, id)!;
        const g = v.game;
        expect(g.sides[me].hand).toEqual(m.game.sides[me].hand);
        expect(g.sides[1 - me].hand.every(isBlank)).toBe(true);
        expect(g.sides.every((s) => s.pile.every(isBlank))).toBe(true);
        expect(g.stacks.flat().every(isBlank)).toBe(true);
        // Counts unchanged, so the screen shows the same.
        g.sides.forEach((s, w) => {
          expect(s.pile).toHaveLength(m.game.sides[w].pile.length);
          expect(s.hand).toHaveLength(m.game.sides[w].hand.length);
        });
        // In Spit the two decks hold the same cards, so check by place, not by card.
        if (name === 'Speed') {
          const sent = JSON.stringify(v);
          const hidden = cardsIn(m.game).filter((c) => !m.game.sides[me].hand.includes(c));
          for (const c of hidden) expect(sent.includes(JSON.stringify(c))).toBe(false);
        }
      }
    });
  }

  it('the middle stays face up for everyone', () => {
    let g = markReady(markReady(newGame(), 0), 1);
    g = turnOver(g);
    const v = maskMatch(match(g), 'a')!;
    expect(v.game.middle).toEqual(g.middle);
  });

  it('a watcher gets no hand at all', () => {
    const v = maskMatch(match(newGame()), 'someone')!;
    expect(v.game.sides.every((s) => s.hand.every(isBlank))).toBe(true);
  });

  it('a move counts only for the sender’s own side and own cards', () => {
    let g = markReady(markReady(newGame(), 0), 1);
    g = turnOver(g);
    const m = match(g);
    const theirs = g.sides[1].hand[0];
    // a plays b's card: not in a's hand, nothing happens.
    expect(apply(m, 'a', { t: 'play', card: theirs })).toBe(m);
    expect(apply(m, 'nobody', { t: 'draw' })).toBe(m);
  });
});
