import { newDeck, SUITS, type Card, type Suit } from '../../lib/cards';
import { shuffle } from '../../lib/random';

/*
 * Horse race – rules
 * - The four Aces are the horses, side by side at the start.
 * - Next to the track lies one face-down card per row.
 * - Everyone bets on a suit. Then the rest of the deck is turned over, card by card:
 *   the Ace of that suit moves up one row.
 * - The first Ace to reach a row whose side card is still face down turns it over, and the
 *   Ace of that card's suit moves up too (before the next card from the deck). Whoever bet on
 *   the Ace that reached the row gives out sips: as many as the row number.
 * - The first Ace past the top row wins. Its backers give out twice the sips they staked;
 *   everyone who bet on another suit drinks their stake.
 * - An Ace nobody bet on doesn't win: it's through, and the race goes on until an Ace
 *   somebody bet on crosses the line. Its cards from then on move nothing.
 * - The deck runs out first (a long track): the turned cards, not the side cards, are shuffled into a new one.
 */

export const ROW_OPTIONS = [5, 6, 7, 8];
export const DEFAULT_ROWS = 6;

/**
 * Premium (master spec 6.13) adds: fewer side cards than rows (spread over the track), and the
 * Mystery Race, where a side card can carry a surprise instead of the usual move:
 * boost (its Ace moves two rows), back (its Ace goes one row down), still (nothing moves).
 */
export type Effect = 'boost' | 'back' | 'still';
export const EFFECTS: Effect[] = ['boost', 'back', 'still'];

export type Step =
  | { kind: 'draw'; card: Card }
  /** A side card turned over because `by` reached its row (with its surprise, in a Mystery Race). */
  | { kind: 'side'; card: Card; row: number; by: Suit; effect?: Effect };

export interface SideCard {
  card: Card;
  open: boolean;
  effect?: Effect;
}

export interface Race {
  rows: number;
  /** How far each Ace is: 0 = start, 1…rows = the rows, rows + 1 = past the finish line. */
  pos: Record<Suit, number>;
  /** One face-down card per row, side[0] next to row 1 (null: a row without one, Premium). */
  side: (SideCard | null)[];
  deck: Card[];
  /** Side cards waiting to be turned over, with the Ace that reached them. */
  queue: { row: number; by: Suit }[];
  /** A side card was just turned over: the next step moves the Ace of its suit (one tap turns it, the next moves it). */
  pending?: { suit: Suit; effect?: Effect } | null;
  last: Step | null;
  winner: Suit | null;
  /** The suits somebody bet on: only those can win. */
  backed: Suit[];
  /** Aces nobody bet on that are past the finish line, first one first. */
  through: Suit[];
  /** What the last card did besides moving an Ace up: took an Ace nobody bet on through, or moved nothing (its Ace was through already). */
  note: 'through' | 'done' | null;
  /** Every card turned over so far (newest last), for the history strip. */
  log: Step[];
}

const ACE = 14;

/** The rows that get a side card when there are `n` of them: spread evenly, the top row always one. */
export const sideRows = (rows: number, n: number) => Array.from({ length: Math.min(n, rows) }, (_, i) => Math.round(((i + 1) * rows) / Math.min(n, rows)));

export function newRace(rows = DEFAULT_ROWS, deck: Card[] = shuffle(newDeck()), backed: Suit[] = [...SUITS], opts: { sides?: number; mystery?: boolean } = {}): Race {
  const rest = deck.filter((c) => c.value !== ACE);
  const at = sideRows(rows, opts.sides ?? rows);
  const cards = rest.slice(0, at.length);
  return {
    rows,
    pos: { hearts: 0, diamonds: 0, spades: 0, clubs: 0 },
    side: Array.from({ length: rows }, (_, i) => {
      const k = at.indexOf(i + 1);
      if (k < 0) return null;
      // A Mystery Race: about every other side card hides a surprise.
      const effect = opts.mystery && Math.random() < 0.6 ? EFFECTS[Math.floor(Math.random() * EFFECTS.length)] : undefined;
      return { card: cards[k], open: false, ...(effect ? { effect } : {}) };
    }),
    deck: rest.slice(at.length),
    queue: [],
    pending: null,
    last: null,
    winner: null,
    backed,
    through: [],
    note: null,
    log: [],
  };
}

/** Move an Ace up one row; queue the side card if it's the first to get there. */
function advance(r: Race, suit: Suit): Race {
  // Through already: it stays past the line.
  if (r.pos[suit] > r.rows) return { ...r, note: 'done' };
  const at = r.pos[suit] + 1;
  const pos = { ...r.pos, [suit]: at };
  if (at > r.rows) {
    if (r.backed.includes(suit)) return { ...r, pos, winner: suit, queue: [] };
    // Nobody bet on it: it's through, and the race goes on.
    return { ...r, pos, through: [...r.through, suit], note: 'through' };
  }
  const side = r.side[at - 1];
  const queued = r.queue.some((q) => q.row === at);
  return { ...r, pos, queue: side && !side.open && !queued ? [...r.queue, { row: at, by: suit }] : r.queue };
}

/**
 * One thing happens: the Ace of a side card just turned over moves, or a waiting side card is turned
 * over, or else the next card from the deck. Turning a side card and moving its Ace are two steps, so
 * the players see the card before the horse runs.
 */
export function step(r: Race): Race {
  if (r.winner) return r;
  if (r.pending) {
    const { suit, effect } = r.pending;
    const ready: Race = { ...r, pending: null, note: null };
    if (effect === 'back') {
      const at = r.pos[suit];
      // At the start or through already: it stays.
      return at > 0 && at <= r.rows ? { ...ready, pos: { ...r.pos, [suit]: at - 1 } } : ready;
    }
    const moved = advance(ready, suit);
    return effect === 'boost' && !moved.winner && moved.pos[suit] <= r.rows ? advance(moved, suit) : moved;
  }
  const [next, ...queue] = r.queue;
  if (next) {
    const { card, effect } = r.side[next.row - 1]!;
    const s: Step = { kind: 'side', card, row: next.row, by: next.by, ...(effect ? { effect } : {}) };
    const opened: Race = { ...r, note: null, queue, side: r.side.map((x, i) => (x && i === next.row - 1 ? { ...x, open: true } : x)), last: s, log: [...r.log, s] };
    // A mystery card that stops the Ace has nothing left to do.
    return effect === 'still' ? opened : { ...opened, pending: { suit: card.suit, ...(effect ? { effect } : {}) } };
  }
  // A long track (Premium) can use up the deck before anyone is home: the turned cards make a new one.
  const [card, ...deck] = r.deck.length ? r.deck : shuffle(newDeck().filter((c) => c.value !== ACE && !r.side.some((x) => x?.card.value === c.value && x.card.suit === c.suit)));
  const s: Step = { kind: 'draw', card };
  return advance({ ...r, note: null, deck, last: s, log: [...r.log, s] }, card.suit);
}

/** Sips the backers of an Ace give out when it turns over the side card in this row. */
export const sipsForRow = (row: number) => row;

/** Everyone stakes sips on their horse before the race. */
export const STAKE_MIN = 1;
export const STAKE_MAX = 10;
export const DEFAULT_STAKE = 1;

/** A winning bet gives out twice its stake (a losing one drinks the stake). */
export const winnings = (stake: number) => stake * 2;

/**
 * What a race brought a bet, in points (the same numbers as the sips): twice the stake for the
 * winner, minus the stake else, plus the rows of the side cards its Ace turned over.
 */
export const racePoints = (r: Race, bet: Suit, stake: number) =>
  (r.winner === bet ? winnings(stake) : -stake) + r.log.reduce((n, s) => n + (s.kind === 'side' && s.by === bet ? sipsForRow(s.row) : 0), 0);

/** The leading Aces, for the commentary. */
export const leaders = (r: Race) => {
  const best = Math.max(...SUITS.map((s) => r.pos[s]));
  return SUITS.filter((s) => r.pos[s] === best);
};
