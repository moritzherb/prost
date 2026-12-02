import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';

/*
 * Accordion: deal one card at a time into a line of piles, left to right. A pile may go on the
 * pile right before it or three before it, if their top cards match in rank or suit: the whole
 * pile moves. Deal everything and squeeze the line together: one pile left wins (rare).
 */

/** How a game is played (Premium may change it, premium.ts). */
export interface AccRules {
  /** What makes two piles match: rank or suit (classic), only the rank, only the suit. */
  match: 'both' | 'rank' | 'suit';
  /** How far back a pile may go: classic 1 or 3; easy 1, 2 or 3; hard only 3; far 1, 3 or 5. */
  reach: 'classic' | 'easy' | 'hard' | 'far';
  /** 52 cards, or 40 / 32 without the low ranks. */
  deck: number;
  /** Cards dealt into the line at the start. */
  start: number;
}
export const CLASSIC_ACC: AccRules = { match: 'both', reach: 'classic', deck: 52, start: 1 };
const REACH: Record<AccRules['reach'], number[]> = { classic: [1, 3], easy: [1, 2, 3], hard: [3], far: [1, 3, 5] };

export interface Game {
  /** Left to right; each pile's top card last. */
  piles: Card[][];
  deck: Card[];
  /** The rules played (absent: the classic ones). */
  rules?: AccRules;
}

/** The cards of a deck of this size (the lowest ranks left out). */
export const deckFor = (r: AccRules) => newDeck().filter((c) => c.value > 14 - r.deck / 4 || c.value === 14);

export function newGame(deck: Card[] = shuffle(newDeck()), rules?: AccRules): Game {
  const g: Game = { piles: [], deck: [...deck], ...(rules ? { rules } : {}) };
  // More than one card dealt at the start (the screen deals the first one).
  let out = g;
  for (let k = 1; k < (rules?.start ?? 1); k++) out = deal(out);
  return out;
}

const top = (p: Card[]) => p[p.length - 1];
const matches = (a: Card, b: Card, r: AccRules = CLASSIC_ACC) => (r.match !== 'suit' && a.value === b.value) || (r.match !== 'rank' && a.suit === b.suit);

/** Where pile `i` may go: one before and/or three before (Premium: other reaches and matches). */
export function targets(g: Game, i: number): number[] {
  const p = g.piles[i];
  if (!p) return [];
  return REACH[g.rules?.reach ?? 'classic'].map((d) => i - d).filter((j) => j >= 0 && matches(top(p), top(g.piles[j]), g.rules));
}

export function deal(g: Game): Game {
  if (!g.deck.length) return g;
  return { ...g, piles: [...g.piles, [g.deck[g.deck.length - 1]]], deck: g.deck.slice(0, -1) };
}

export function move(g: Game, from: number, to: number): Game {
  if (!targets(g, from).includes(to)) return g;
  const piles = g.piles.map((p, i) => (i === to ? [...p, ...g.piles[from]] : p)).filter((_, i) => i !== from);
  return { ...g, piles };
}

export const anyMove = (g: Game) => g.piles.some((_, i) => targets(g, i).length > 0);
export const over = (g: Game) => !g.deck.length && !anyMove(g);
export const won = (g: Game) => over(g) && g.piles.length === 1;
