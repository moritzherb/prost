// Elevens. Approved rules (Phase 3 backlog and docs/PHASE3_PLAN.md, Q14): 2 to 5 players, four
// cards each and four in the middle. On a turn a player plays one card: a number card (Ace = 1)
// takes middle cards that add up to 11 with it; a Queen takes one Queen from the middle and a King
// one King; a Jack sweeps the middle. A card that takes nothing stays in the middle. When every hand
// is empty, everyone gets four more while the deck has four for each (no shorter hands). Cards left
// in the middle at the end belong to nobody. Most cards taken wins.
//
// Played in a room (net/hosted.ts): the host holds this state; each phone sees only `viewFor`.
import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';
import { isCard, low, sameCard, seatOf, without, type Seat } from '../hands/seats';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const HAND = 4;

export interface Play {
  by: number;
  card: Card;
  took: Card[];
}

export interface Game {
  seats: Seat[];
  deck: Card[];
  middle: Card[];
  hands: Card[][];
  taken: Card[][];
  turn: number;
  last: Play | null;
  /** Whoever took the most cards, once the game is over. */
  winners: number[] | null;
}

export type Action = { k: 'start'; seats: Seat[] } | { k: 'play'; card: Card; take: Card[] } | { k: 'again' };

const isNumber = (c: Card) => c.value <= 10 || c.value === 14;

export function newGame(seats: Seat[], starter = 0): Game {
  const deck = shuffle(newDeck());
  const hands = seats.map(() => deck.splice(-HAND));
  const middle = deck.splice(-HAND);
  return { seats, deck, middle, hands, taken: seats.map(() => []), turn: starter % seats.length, last: null, winners: null };
}

/**
 * Is playing `card` and taking `take` from the middle allowed? Taking nothing is always allowed
 * (the card stays in the middle), except for a Jack, which always sweeps.
 */
export function legal(middle: Card[], card: Card, take: Card[]): boolean {
  if (!take.every((t) => middle.some((m) => sameCard(m, t)))) return false;
  if (new Set(take.map((t) => `${t.value}${t.suit}`)).size !== take.length) return false;
  if (card.value === 11) return take.length === middle.length;
  if (!take.length) return true;
  if (card.value === 12 || card.value === 13) return take.length === 1 && take[0].value === card.value;
  return isNumber(card) && take.every(isNumber) && low(card) + take.reduce((s, t) => s + low(t), 0) === 11;
}

/** The ways this card can take cards from the middle (none: it stays there). */
export function captures(middle: Card[], card: Card): Card[][] {
  if (card.value === 11) return [middle];
  if (card.value === 12 || card.value === 13) return middle.filter((m) => m.value === card.value).map((m) => [m]);
  const nums = middle.filter(isNumber);
  const out: Card[][] = [];
  const walk = (i: number, picked: Card[], sum: number) => {
    if (sum === 11) out.push(picked);
    if (sum >= 11) return;
    for (let j = i; j < nums.length; j++) walk(j + 1, [...picked, nums[j]], sum + low(nums[j]));
  };
  walk(0, [], low(card));
  return out.filter((t) => t.length);
}

function play(g: Game, card: Card, take: Card[]): Game | null {
  const hand = without(g.hands[g.turn], card);
  if (!hand || !legal(g.middle, card, card.value === 11 ? g.middle : take)) return null;
  const took = card.value === 11 ? g.middle : take;
  const kept = took.length > 0 || card.value === 11;
  const middle = kept ? g.middle.filter((m) => !took.some((t) => sameCard(t, m))) : [...g.middle, card];
  const hands = g.hands.map((h, i) => (i === g.turn ? hand : h));
  const taken = g.taken.map((t, i) => (i === g.turn && kept ? [...t, card, ...took] : t));
  let next: Game = { ...g, middle, hands, taken, turn: (g.turn + 1) % g.seats.length, last: { by: g.turn, card, took } };
  if (hands.every((h) => !h.length)) {
    if (next.deck.length >= HAND * g.seats.length) {
      const deck = [...next.deck];
      next = { ...next, deck, hands: g.seats.map(() => deck.splice(-HAND)) };
    } else {
      const most = Math.max(...taken.map((t) => t.length));
      next = { ...next, turn: -1, winners: taken.map((t, i) => (t.length === most ? i : -1)).filter((i) => i >= 0) };
    }
  }
  return next;
}

export function apply(g: Game | null, a: Action, from: string, host: boolean): Game | null {
  if (!a || typeof a !== 'object') return null;
  if (a.k === 'start') {
    if (!host || (g && !g.winners)) return null;
    if (!Array.isArray(a.seats) || a.seats.length < MIN_PLAYERS || a.seats.length > MAX_PLAYERS) return null;
    return newGame(a.seats);
  }
  if (!g) return null;
  if (a.k === 'again') return host && g.winners ? newGame(g.seats, (g.last?.by ?? 0) + 1) : null;
  if (a.k === 'play') {
    if (g.winners || seatOf(g.seats, from) !== g.turn) return null;
    if (!isCard(a.card) || !Array.isArray(a.take) || !a.take.every(isCard)) return null;
    return play(g, a.card, a.take);
  }
  return null;
}

/* ---------- What one phone sees ---------- */

export interface View {
  seats: Seat[];
  me: number;
  hand: Card[];
  middle: Card[];
  /** Cards in each hand and cards each player took (counts only). */
  cards: number[];
  taken: number[];
  deck: number;
  turn: number;
  last: Play | null;
  winners: number[] | null;
}

export function viewFor(g: Game | null, id: string): View | null {
  if (!g) return null;
  const me = seatOf(g.seats, id);
  return {
    seats: g.seats,
    me,
    hand: me >= 0 ? g.hands[me] : [],
    middle: g.middle,
    cards: g.hands.map((h) => h.length),
    taken: g.taken.map((t) => t.length),
    deck: g.deck.length,
    turn: g.turn,
    last: g.last,
    winners: g.winners,
  };
}
