// Pairs (the matching game sometimes called Memory): all cards face down, turn some over, keep the
// ones that match. Approved rules (docs/PHASE3_PLAN.md, Q5): one 52-card deck; a pair is two cards
// of the same rank and colour; two players, most pairs wins; Solo counts turns and time. Harder
// variants: two decks (104 cards, the board scrolls) and sets of four of the same rank, any suit.
import { cardColor, newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';

export type Match = 'pairs' | 'fours';
export type Decks = 1 | 2;
export type Mode = 'solo' | 'duel';

export interface Setup {
  mode: Mode;
  decks: Decks;
  match: Match;
}

export const DEFAULT_SETUP: Setup = { mode: 'duel', decks: 1, match: 'pairs' };

export function cleanSetup(raw: unknown): Setup {
  const r = (raw ?? {}) as Partial<Setup>;
  return {
    mode: r.mode === 'solo' ? 'solo' : 'duel',
    decks: r.decks === 2 ? 2 : 1,
    match: r.match === 'fours' ? 'fours' : 'pairs',
  };
}

export interface Pairs {
  cards: Card[];
  /** Matched and off the board. */
  gone: boolean[];
  /** Turned over in this turn, in order. */
  open: number[];
  /** Cards in a set: 2 for pairs, 4 for fours. */
  need: 2 | 4;
  match: Match;
  /** Sets found, per player (one entry in Solo). */
  scores: number[];
  /** Whose turn it is. */
  turn: number;
  /** Turns finished (Solo's score). */
  turns: number;
  /** The open cards are a set ('hit') or can't be one ('miss'): they stay up until settle(). */
  shown: 'hit' | 'miss' | null;
  over: boolean;
}

export function newPairs(setup: Setup, players: number, starter = 0, deck?: Card[]): Pairs {
  const cards = deck ?? shuffle(Array.from({ length: setup.decks }, newDeck).flat());
  return {
    cards,
    gone: cards.map(() => false),
    open: [],
    need: setup.match === 'fours' ? 4 : 2,
    match: setup.match,
    scores: Array.from({ length: Math.max(1, players) }, () => 0),
    turn: starter,
    turns: 0,
    shown: null,
    over: false,
  };
}

/** Do these cards still belong to one set? (Same rank; for pairs, same colour too.) */
export function together(cards: Card[], match: Match) {
  const [a] = cards;
  return cards.every((c) => c.value === a.value && (match === 'fours' || cardColor(c) === cardColor(a)));
}

/** Sets on the whole board. */
export const sets = (g: Pairs) => g.cards.length / g.need;

/** Turn one card over. When the open cards make a set, or can no longer make one, they stay shown. */
export function turnOver(g: Pairs, i: number): Pairs {
  if (g.over || g.shown || g.gone[i] || g.open.includes(i) || i < 0 || i >= g.cards.length) return g;
  const open = [...g.open, i];
  const cards = open.map((j) => g.cards[j]);
  const shown = !together(cards, g.match) ? 'miss' : open.length === g.need ? 'hit' : null;
  return { ...g, open, shown };
}

/**
 * After the shown cards: a set leaves the board and the same player goes on; a miss turns the
 * cards back and the turn passes. The game ends with the last set.
 */
export function settle(g: Pairs): Pairs {
  if (!g.shown) return g;
  if (g.shown === 'miss') {
    return { ...g, open: [], shown: null, turns: g.turns + 1, turn: (g.turn + 1) % g.scores.length };
  }
  const gone = [...g.gone];
  for (const j of g.open) gone[j] = true;
  const scores = [...g.scores];
  scores[g.turn] += 1;
  return { ...g, gone, scores, open: [], shown: null, turns: g.turns + 1, over: gone.every(Boolean) };
}

/** The leaders by sets found (two on a draw). */
export function leaders(g: Pairs) {
  const top = Math.max(...g.scores);
  return g.scores.flatMap((s, i) => (s === top ? [i] : []));
}

/** A Solo result kept on the phone, per variant. */
export interface Best {
  turns: number;
  ms: number;
}

export const bestKey = (s: Setup) => `pairs:best:${s.decks}-${s.match}`;

/** Fewer turns is better; on the same turns, the faster time. */
export const better = (a: Best, b: Best | null) => !b || a.turns < b.turns || (a.turns === b.turns && a.ms < b.ms);

export function cleanBest(raw: unknown): Best | null {
  const r = raw as Partial<Best> | null;
  return r && Number.isFinite(r.turns) && Number.isFinite(r.ms) && r.turns! > 0 && r.ms! >= 0 ? { turns: r.turns!, ms: r.ms! } : null;
}

/** A time as minutes and seconds, e.g. 3:07. */
export function clock(ms: number) {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
