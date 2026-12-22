import { describe, expect, it } from 'vitest';
import { BLANK } from '../../net/table';
import { newGame } from './logic';
import { sessionFor } from './FuckTheDealer';

const seats = ['host', 'deck', 'c'].map((id) => ({ id, name: id, avatar: '🙂', color: '#000' }));
const session = { seats, game: newGame(3, 0), deckId: 'deck' };

describe('FTD: the deck stays on the host', () => {
  it('only the deck phone and the table get the card in play; nobody gets the rest of the deck', () => {
    const deck = session.game.deck;
    const deckPhone = sessionFor(session, 'deck', 'host')!.game.deck;
    const table = sessionFor(session, 'host', 'host')!.game.deck;
    const other = sessionFor(session, 'c', 'host')!.game.deck;
    expect(deckPhone[0]).toEqual(deck[0]);
    expect(table[0]).toEqual(deck[0]);
    expect(other[0]).toBe(BLANK);
    for (const v of [deckPhone, table, other]) {
      expect(v).toHaveLength(deck.length);
      expect(v.slice(1).every((c) => c === BLANK)).toBe(true);
    }
  });

  it('with the host’s phone as the deck, the other table phone gets the card and the host table view does not', () => {
    const s = { ...session, deckId: 'host', tableId: 'deck' };
    expect(sessionFor(s, 'deck', 'host')!.game.deck[0]).toEqual(s.game.deck[0]);
    expect(sessionFor(s, 'c', 'host')!.game.deck[0]).toBe(BLANK);
  });
});
