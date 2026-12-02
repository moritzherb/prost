import { describe, expect, it } from 'vitest';
import { CLASSIC_DECK, deckFrom, jumpIn, newDeck, newGame, play, playable, type Card, type ClashRules, type Game } from './logic';
import { allowedClash, CLASSIC_CLASH, cleanClash } from './premium';

let id = 1000;
const n = (color: Card['color'], value: number): Card => ({ id: id++, color, kind: 'number', value });
const a = (color: Card['color'], kind: Card['kind']): Card => ({ id: id++, color, kind });
const game = (rules: ClashRules | undefined, hands: Card[][], topCard: Card, over: Partial<Game> = {}): Game => ({
  deck: [n('jade', 1), n('jade', 2), n('jade', 3), n('jade', 4), n('jade', 5)],
  discard: [topCard],
  hands,
  turn: 0,
  dir: 1,
  color: topCard.color ?? 'crimson',
  drawn: null,
  lastCard: null,
  penalty: null,
  winner: null,
  events: [],
  seq: 0,
  ...(rules ? { rules } : {}),
  ...over,
});

describe('Color Clash custom rules', () => {
  it('the classic deck spec is exactly the 108-card deck', () => {
    const d = deckFrom(CLASSIC_DECK);
    expect(d).toHaveLength(108);
    const key = (c: Card) => `${c.color}-${c.kind}-${c.value ?? ''}`;
    expect(d.map(key).sort()).toEqual(newDeck().map(key).sort());
  });

  it('a deck of your own: fewer colours, more of a card type', () => {
    const d = deckFrom({ ...CLASSIC_DECK, colors: ['crimson', 'jade'], burden: 4, spectrum: 0 });
    expect(new Set(d.filter((c) => c.color).map((c) => c.color))).toEqual(new Set(['crimson', 'jade']));
    expect(d.filter((c) => c.kind === 'burden')).toHaveLength(8);
    expect(d.filter((c) => c.kind === 'spectrum')).toHaveLength(0);
    expect(new Set(d.map((c) => c.id)).size).toBe(d.length);
  });

  it('a deck too small for the table falls back to the classic deck', () => {
    const tiny = { ...CLASSIC_DECK, colors: ['crimson', 'jade'] as Card['color'][], numbers: 1, zero: 0, block: 0, turnaround: 0, burden: 0, spectrum: 0, overload: 0 };
    const g = newGame(6, undefined, { ...CLASSIC_CLASH, deck: tiny as typeof CLASSIC_DECK });
    expect(g.deck.length + g.discard.length + g.hands.flat().length).toBe(108);
    expect(g.rules?.deck).toBeNull();
  });

  it('Chaos: a +2 answers a +4 and the other way round', () => {
    const rules = { ...CLASSIC_CLASH, mode: 'chaos' as const };
    const burden = a('azure', 'burden');
    const g = game(rules, [[burden, n('azure', 3)], [n('jade', 1)]], a(null, 'overload'), { penalty: { kind: 'overload', n: 4 }, color: 'azure' });
    expect(playable(g, 0, burden)).toBe(true);
    const after = play(g, 0, burden.id);
    expect(after.penalty).toEqual({ kind: 'burden', n: 6 });
    expect(playable({ ...g, rules: undefined }, 0, burden)).toBe(false);
  });

  it('Reverse: play starts the other way round, and the next number down goes on in any colour', () => {
    const rules = { ...CLASSIC_CLASH, mode: 'reverse' as const };
    const g = newGame(3, undefined, rules);
    expect(g.dir).toBe(-1);
    expect(g.turn).toBe(2);
    const t = game(rules, [[n('jade', 5), n('jade', 3)], [n('azure', 1)]], n('crimson', 6));
    expect(playable(t, 0, t.hands[0][0])).toBe(true);
    expect(playable(t, 0, t.hands[0][1])).toBe(false);
    expect(playable({ ...t, rules: undefined }, 0, t.hands[0][0])).toBe(false);
  });

  it('Dazwischen werfen: only the very same card, out of turn; the thrower takes over', () => {
    const rules = { ...CLASSIC_CLASH, jumpIn: true };
    const top = n('jade', 4);
    const same = n('jade', 4);
    const g = game(rules, [[n('azure', 1), n('azure', 2)], [n('azure', 3)], [same, n('crimson', 9)], [n('amber', 7)]], top, { color: 'jade' });
    const after = jumpIn(g, 2, same.id);
    expect(after.discard.at(-1)).toEqual(same);
    // The thrower took over: the next one after them plays (seat 0, who was up, is skipped).
    expect(after.turn).toBe(3);
    expect(jumpIn(g, 2, g.hands[2][1].id)).toBe(g);
    expect(jumpIn(g, 1, g.hands[1][0].id)).toBe(g);
    // Off without the rule.
    const off = { ...g, rules: undefined };
    expect(jumpIn(off, 2, same.id)).toBe(off);
  });

  it('Dazwischen werfen with an action: a Block on a Block skips the one after the thrower', () => {
    const rules = { ...CLASSIC_CLASH, jumpIn: true };
    const top = a('azure', 'block');
    const same = a('azure', 'block');
    const g = game(rules, [[n('jade', 1), n('jade', 2)], [n('jade', 3)], [same, n('jade', 5)], [n('jade', 6)]], top, { color: 'azure', turn: 0 });
    expect(jumpIn(g, 2, same.id).turn).toBe(0);
  });

  it('only real values; without Premium the classic game', () => {
    expect(cleanClash({ mode: 'x', jumpIn: 'yes', deck: { colors: ['crimson'], numbers: 2 } })).toEqual(CLASSIC_CLASH);
    const custom = { mode: 'reverse', jumpIn: true, deck: { ...CLASSIC_DECK, burden: 4 } };
    expect(cleanClash(custom)).toEqual(custom);
    expect(allowedClash(custom, () => false)).toEqual(CLASSIC_CLASH);
    expect(allowedClash(custom, (id) => id === 'color-clash.deck')).toEqual({ ...CLASSIC_CLASH, deck: custom.deck });
    expect(allowedClash(custom, () => true)).toEqual(custom);
  });
});
