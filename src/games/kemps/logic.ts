// Kemp's, approved as Q17. Four players in two teams of two (seats 1 and 3 against 2 and 4),
// each on their own phone.
// - Four cards each, four face up in the middle. Everyone swaps cards with the middle at the same
//   time (free for all).
// - When all four players pass, the dealer clears the middle and lays four new cards.
// - Collect four of a kind and give your partner your secret signal (a real one, at the table).
//   Your partner taps Kemp's: if you hold four of a kind, your team scores a point.
// - Spot the other team's signal and tap Steal on one of them: if that player holds four of a kind,
//   your team scores the point instead.
// - A call that's wrong does nothing (no penalties were approved).
// - After a point the cards are dealt again and the dealer moves on. First team to 4 points wins.
// Played in a room (net/hosted.ts): the host holds this state; each phone sees only `viewFor`.
import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';
import { isCard, sameCard, seatOf, type Seat } from '../hands/seats';

export const PLAYERS = 4;
export const HAND = 4;
export const TARGET = 4;

export const teamOf = (s: number) => s % 2;
export const partnerOf = (s: number) => (s + 2) % 4;

export interface Call {
  by: number;
  kind: 'kemps' | 'steal';
  /** Whose hand was called. */
  on: number;
  right: boolean;
  /** The four of a kind, shown to everyone once a call was right. */
  cards: Card[] | null;
}

export interface Game {
  seats: Seat[];
  dealer: number;
  deck: Card[];
  discard: Card[];
  hands: Card[][];
  middle: Card[];
  passed: boolean[];
  score: [number, number];
  phase: 'play' | 'point' | 'over';
  last: Call | null;
  round: number;
}

export type Action = { k: 'start'; seats: Seat[] } | { k: 'swap'; mine: Card; theirs: Card } | { k: 'pass' } | { k: 'kemps' } | { k: 'steal'; on: number } | { k: 'next' } | { k: 'again' };

export const isFour = (hand: Card[]) => hand.length === HAND && hand.every((c) => c.value === hand[0].value);

function deal(seats: Seat[], dealer: number, score: [number, number], round: number, deck: Card[] = shuffle(newDeck())): Game {
  const hands = seats.map((_, s) => deck.slice(s * HAND, (s + 1) * HAND));
  const at = seats.length * HAND;
  return { seats, dealer, deck: deck.slice(at + HAND), discard: [], hands, middle: deck.slice(at, at + HAND), passed: seats.map(() => false), score, phase: 'play', last: null, round };
}

export const newGame = (seats: Seat[], deck?: Card[]) => deal(seats, 0, [0, 0], 1, deck);

function swap(g: Game, s: number, mine: Card, theirs: Card): Game | null {
  const i = g.hands[s].findIndex((c) => sameCard(c, mine));
  const j = g.middle.findIndex((c) => sameCard(c, theirs));
  if (i < 0 || j < 0) return null;
  return {
    ...g,
    hands: g.hands.map((h, k) => (k === s ? h.map((c, x) => (x === i ? theirs : c)) : h)),
    middle: g.middle.map((c, x) => (x === j ? mine : c)),
    // The middle changed: everyone looks again.
    passed: g.passed.map(() => false),
    last: null,
  };
}

function pass(g: Game, s: number): Game | null {
  if (g.passed[s]) return null;
  const passed = g.passed.map((p, k) => p || k === s);
  if (!passed.every(Boolean)) return { ...g, passed };
  // Everyone passed: four new cards in the middle (the old ones are cleared away).
  let deck = g.deck;
  let discard = [...g.discard, ...g.middle];
  if (deck.length < HAND) {
    deck = [...deck, ...shuffle(discard)];
    discard = [];
  }
  return { ...g, deck: deck.slice(HAND), discard, middle: deck.slice(0, HAND), passed: g.passed.map(() => false), last: null };
}

function call(g: Game, by: number, kind: Call['kind'], on: number): Game | null {
  const ok = kind === 'kemps' ? on === partnerOf(by) : teamOf(on) !== teamOf(by);
  if (!ok || on < 0 || on >= PLAYERS) return null;
  // A second tap of the same call, with nothing changed since, is the same call: ignored (not a rule).
  if (g.last && g.last.by === by && g.last.kind === kind && g.last.on === on) return null;
  const right = isFour(g.hands[on]);
  const last: Call = { by, kind, on, right, cards: right ? g.hands[on] : null };
  if (!right) return { ...g, last };
  const team = teamOf(by);
  const score: [number, number] = team === 0 ? [g.score[0] + 1, g.score[1]] : [g.score[0], g.score[1] + 1];
  return { ...g, score, last, phase: score[team] >= TARGET ? 'over' : 'point' };
}

export function apply(g: Game | null, a: Action, from: string, host: boolean): Game | null {
  if (!a || typeof a !== 'object') return null;
  if (a.k === 'start') {
    if (!host || (g && g.phase !== 'over')) return null;
    if (!Array.isArray(a.seats) || a.seats.length !== PLAYERS) return null;
    return newGame(a.seats);
  }
  if (!g) return null;
  if (a.k === 'again') return host && g.phase === 'over' ? newGame(g.seats) : null;
  if (a.k === 'next') return host && g.phase === 'point' ? deal(g.seats, (g.dealer + 1) % PLAYERS, g.score, g.round + 1) : null;
  const s = seatOf(g.seats, from);
  if (s < 0 || g.phase !== 'play') return null;
  if (a.k === 'swap') return isCard(a.mine) && isCard(a.theirs) ? swap(g, s, a.mine, a.theirs) : null;
  if (a.k === 'pass') return pass(g, s);
  if (a.k === 'kemps') return call(g, s, 'kemps', partnerOf(s));
  if (a.k === 'steal') return Number.isInteger(a.on) ? call(g, s, 'steal', a.on) : null;
  return null;
}

/* ---------- What one phone sees ---------- */

export interface View {
  seats: Seat[];
  me: number;
  hand: Card[];
  middle: Card[];
  passed: boolean[];
  score: [number, number];
  dealer: number;
  phase: Game['phase'];
  last: Call | null;
  round: number;
}

export function viewFor(g: Game | null, id: string): View | null {
  if (!g) return null;
  const me = seatOf(g.seats, id);
  return { seats: g.seats, me, hand: me >= 0 ? g.hands[me] : [], middle: g.middle, passed: g.passed, score: g.score, dealer: g.dealer, phase: g.phase, last: g.last, round: g.round };
}
