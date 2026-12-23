// King's Corner. Approved rules (Phase 3 backlog, Q10): 2 to 4 players, seven cards each; four
// cards face up beside the deck (north, east, south, west) and four empty corners. A turn starts by
// drawing a card. Then the player may play cards: on a pile, one rank lower in the other colour
// (Ace low); a King only into an empty corner; any card into an empty side space. A whole pile may
// move onto another when its bottom card fits on that pile's top card. The player ends the turn
// when done. First to empty their hand wins.
//
// Played in a room (net/hosted.ts): the host holds this state; each phone sees only `viewFor`.
import { cardColor, newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';
import { isCard, low, seatOf, without, type Seat } from '../hands/seats';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const HAND = 7;
/** Piles 0–3 are the sides (N, E, S, W), 4–7 the corners. */
export const SIDES = 4;
export const PILES = 8;

export interface Game {
  seats: Seat[];
  deck: Card[];
  piles: Card[][];
  hands: Card[][];
  turn: number;
  winner: number | null;
  /** Moves made this turn (for the screen: what just happened). */
  moves: number;
}

export type Action = { k: 'start'; seats: Seat[] } | { k: 'play'; card: Card; pile: number } | { k: 'move'; from: number; to: number } | { k: 'end' } | { k: 'again' };

const isCorner = (p: number) => p >= SIDES;

/** May `card` go on top of `pile`? */
export function fits(pile: Card[], card: Card, index: number): boolean {
  const top = pile.at(-1);
  if (!top) return isCorner(index) ? card.value === 13 : true;
  return low(card) === low(top) - 1 && cardColor(card) !== cardColor(top);
}

/** The player whose turn starts draws a card (none when the deck is empty). */
function draw(g: Game): Game {
  if (!g.deck.length) return g;
  const deck = [...g.deck];
  const hands = g.hands.map((h, i) => (i === g.turn ? [...h, deck.pop()!] : h));
  return { ...g, deck, hands };
}

export function newGame(seats: Seat[], starter = 0): Game {
  const deck = shuffle(newDeck());
  const hands = seats.map(() => deck.splice(-HAND));
  const piles = Array.from({ length: PILES }, (_, i) => (i < SIDES ? [deck.pop()!] : []));
  return draw({ seats, deck, piles, hands, turn: starter % seats.length, winner: null, moves: 0 });
}

function play(g: Game, card: Card, pile: number): Game | null {
  const hand = without(g.hands[g.turn], card);
  if (!hand || !Number.isInteger(pile) || pile < 0 || pile >= PILES || !fits(g.piles[pile], card, pile)) return null;
  const piles = g.piles.map((p, i) => (i === pile ? [...p, card] : p));
  const hands = g.hands.map((h, i) => (i === g.turn ? hand : h));
  return { ...g, piles, hands, moves: g.moves + 1, winner: hand.length ? null : g.turn };
}

function move(g: Game, from: number, to: number): Game | null {
  const ok = (p: number) => Number.isInteger(p) && p >= 0 && p < PILES;
  if (!ok(from) || !ok(to) || from === to) return null;
  const src = g.piles[from];
  const dst = g.piles[to];
  if (!src.length || !dst.length || !fits(dst, src[0], to)) return null;
  const piles = g.piles.map((p, i) => (i === to ? [...dst, ...src] : i === from ? [] : p));
  return { ...g, piles, moves: g.moves + 1 };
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
  if (a.k === 'play') return isCard(a.card) ? play(g, a.card, a.pile) : null;
  if (a.k === 'move') return move(g, a.from, a.to);
  if (a.k === 'end') return draw({ ...g, turn: (g.turn + 1) % g.seats.length, moves: 0 });
  return null;
}

/** Where this card can go right now (the screen offers those piles). */
export const placesFor = (piles: Card[][], card: Card) => piles.map((p, i) => (fits(p, card, i) ? i : -1)).filter((i) => i >= 0);

/** Which piles this pile can move onto. */
export const movesFor = (piles: Card[][], from: number) =>
  piles[from].length ? piles.map((p, i) => (i !== from && p.length && fits(p, piles[from][0], i) ? i : -1)).filter((i) => i >= 0) : [];

/* ---------- What one phone sees ---------- */

export interface View {
  seats: Seat[];
  me: number;
  hand: Card[];
  piles: Card[][];
  cards: number[];
  deck: number;
  turn: number;
  winner: number | null;
  moves: number;
}

export function viewFor(g: Game | null, id: string): View | null {
  if (!g) return null;
  const me = seatOf(g.seats, id);
  return { seats: g.seats, me, hand: me >= 0 ? g.hands[me] : [], piles: g.piles, cards: g.hands.map((h) => h.length), deck: g.deck.length, turn: g.turn, winner: g.winner, moves: g.moves };
}
