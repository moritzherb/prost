// Gin. Approved rules (Phase 3 backlog and docs/PHASE3_PLAN.md, Q6): 2 to 6 players, one 52-card
// deck without jokers, seven cards each, a stock and a discard pile. On a turn a player draws one
// card (from the stock or the top of the discard pile) and discards one. Melds are three or four
// cards of one rank, or three or four in sequence in one suit; all seven in one sequence also count;
// no card in two melds; the Ace is high or low, never K-A-2. Whoever can lay all seven cards down
// in melds wins. When the stock runs out, the discard pile except its top card is shuffled into a
// new stock. Nothing else from Gin Rummy (no knocking, no points).
//
// Played in a room (net/hosted.ts): the host holds this state; each phone sees only `viewFor`.
import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';
import { isCard, seatOf, without, type Seat } from '../hands/seats';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const HAND = 7;

export interface Game {
  seats: Seat[];
  stock: Card[];
  discard: Card[];
  hands: Card[][];
  turn: number;
  /** The player has drawn this turn and now discards. */
  drawn: boolean;
  /** Where the turn's card came from (the discard pile's card is public). */
  took: 'stock' | 'discard' | null;
  winner: number | null;
  /** The winner's seven cards, laid down as melds. */
  melds: Card[][] | null;
}

export type Action = { k: 'start'; seats: Seat[] } | { k: 'draw'; from: 'stock' | 'discard' } | { k: 'discard'; card: Card } | { k: 'gin'; card: Card } | { k: 'again' };

/** Three or four of one rank. */
const isSet = (cards: Card[]) => (cards.length === 3 || cards.length === 4) && cards.every((c) => c.value === cards[0].value);

/** In sequence in one suit, Ace high or low (never both ends at once: no K-A-2). */
export function isRun(cards: Card[]) {
  if (cards.length < 3 || !cards.every((c) => c.suit === cards[0].suit)) return false;
  const tryWith = (aceLow: boolean) => {
    const v = cards.map((c) => (c.value === 14 && aceLow ? 1 : c.value)).sort((a, b) => a - b);
    return v.every((x, i) => i === 0 || x === v[i - 1] + 1);
  };
  return tryWith(false) || tryWith(true);
}

const isMeld = (cards: Card[]) => isSet(cards) || ((cards.length === 3 || cards.length === 4) && isRun(cards));

/** The seven cards laid down as melds (a 3 and a 4, or one run of 7), or null when they can't be. */
export function meldsOf(hand: Card[]): Card[][] | null {
  if (hand.length !== HAND) return null;
  if (isRun(hand)) return [hand];
  // Every way to pick three cards; the other four must be a meld too.
  for (let a = 0; a < 7; a++)
    for (let b = a + 1; b < 7; b++)
      for (let c = b + 1; c < 7; c++) {
        const three = [hand[a], hand[b], hand[c]];
        const four = hand.filter((_, i) => i !== a && i !== b && i !== c);
        if (isMeld(three) && isMeld(four)) return [three, four];
      }
  return null;
}

export function newGame(seats: Seat[], starter = 0): Game {
  const stock = shuffle(newDeck());
  const hands = seats.map(() => stock.splice(-HAND));
  const discard = [stock.pop()!];
  return { seats, stock, discard, hands, turn: starter % seats.length, drawn: false, took: null, winner: null, melds: null };
}

function draw(g: Game, from: 'stock' | 'discard'): Game | null {
  let stock = g.stock;
  let discard = g.discard;
  if (from === 'stock' && !stock.length) {
    // The discard pile except its top card becomes the new stock.
    if (discard.length < 2) return null;
    stock = shuffle(discard.slice(0, -1));
    discard = discard.slice(-1);
  }
  const pile = from === 'stock' ? stock : discard;
  if (!pile.length) return null;
  const card = pile[pile.length - 1];
  const rest = pile.slice(0, -1);
  const hands = g.hands.map((h, i) => (i === g.turn ? [...h, card] : h));
  return { ...g, hands, stock: from === 'stock' ? rest : stock, discard: from === 'discard' ? rest : discard, drawn: true, took: from };
}

function drop(g: Game, card: Card, gin: boolean): Game | null {
  const hand = without(g.hands[g.turn], card);
  if (!hand) return null;
  const hands = g.hands.map((h, i) => (i === g.turn ? hand : h));
  const discard = [...g.discard, card];
  if (gin) {
    const melds = meldsOf(hand);
    return melds ? { ...g, hands, discard, winner: g.turn, melds } : null;
  }
  return { ...g, hands, discard, turn: (g.turn + 1) % g.seats.length, drawn: false, took: null };
}

export function apply(g: Game | null, a: Action, from: string, host: boolean): Game | null {
  if (!a || typeof a !== 'object') return null;
  if (a.k === 'start') {
    if (!host || (g && g.winner == null)) return null;
    if (!Array.isArray(a.seats) || a.seats.length < MIN_PLAYERS || a.seats.length > MAX_PLAYERS) return null;
    return newGame(a.seats);
  }
  if (!g) return null;
  if (a.k === 'again') return host && g.winner != null ? newGame(g.seats, g.winner + 1) : null;
  if (g.winner != null || seatOf(g.seats, from) !== g.turn) return null;
  if (a.k === 'draw') return !g.drawn && (a.from === 'stock' || a.from === 'discard') ? draw(g, a.from) : null;
  if (a.k === 'discard' || a.k === 'gin') return g.drawn && isCard(a.card) ? drop(g, a.card, a.k === 'gin') : null;
  return null;
}

/** Which card to throw away to go out with the rest, if any (the screen offers Gin then). */
export function ginDiscards(hand: Card[]): Card[] {
  return hand.length === HAND + 1 ? hand.filter((c) => meldsOf(without(hand, c)!) != null) : [];
}

/* ---------- What one phone sees ---------- */

export interface View {
  seats: Seat[];
  me: number;
  hand: Card[];
  cards: number[];
  stock: number;
  /** The discard pile's top card (the ones under it aren't shown). */
  top: Card | null;
  discards: number;
  turn: number;
  drawn: boolean;
  took: 'stock' | 'discard' | null;
  winner: number | null;
  melds: Card[][] | null;
}

export function viewFor(g: Game | null, id: string): View | null {
  if (!g) return null;
  const me = seatOf(g.seats, id);
  return {
    seats: g.seats,
    me,
    hand: me >= 0 ? g.hands[me] : [],
    cards: g.hands.map((h) => h.length),
    stock: g.stock.length,
    top: g.discard.at(-1) ?? null,
    discards: g.discard.length,
    turn: g.turn,
    drawn: g.drawn,
    took: g.took,
    winner: g.winner,
    // The winning hand is shown to everyone once the game is over.
    melds: g.melds,
  };
}
