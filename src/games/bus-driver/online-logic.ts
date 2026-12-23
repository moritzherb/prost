import { SUITS, type Card } from '../../lib/cards';
import type { Guess, Outcome } from './logic';
import type { Player } from '../../state/AppState';
import type { RideStats } from './RideFinish';
import { classicQuestions, type RideSetup } from './premium';
import { answerRide, type RideState } from './ride';
import { allowedSlots, answerBoard, type BoardState } from './board';
import { buildPyramid, rowOfFlip, rowSips, type SipMode } from './pyramid-logic';

/*
 * Bus Driver on several phones (BusDriverOnline.tsx). One state for the room, kept by the host
 * (net/shared.ts). Part 1 and the tiebreaker are the host's to play, everyone else watches. In the
 * pyramid each player lays their own cards from their own phone; on the bus the driver answers on
 * theirs. `guestMove` is the host's check that a guest only made a move of their own.
 */

/** Part 1 as on one phone (BusDriver's state): only what this file needs to know of it. */
export interface MainLike {
  seats: { player: Player; hand: Card[] }[];
  driver: Player | null;
}

/** Part 1 as far as a player leaving changes it (BusDriver's State). */
export interface MainSeats extends MainLike {
  stage: string;
  round: number;
  turn: number;
  reveal: unknown;
  tied: Player[];
  /** Risky mode: part 1 has 5 questions instead of 4. */
  risky: boolean;
}

/** The pyramid on several phones: nothing is laid by itself, each player lays their own cards. */
export interface PyrOnline {
  rows: number;
  sipMode: SipMode;
  cards: Card[];
  toppedUp: boolean;
  /** Cards turned so far; the last one turned is the one cards are laid on. */
  flips: number;
  /** By seat (part 1's order). */
  hands: Card[][];
  /** Per turned card, per seat: what was laid on it. */
  laid: Card[][][];
  gave: number[];
  /** The host has shown who drives. */
  over: boolean;
}

export interface RideProgress {
  /** Questions (classic road) or rows (a board) right in this go. */
  at: number;
  total: number;
  attempt: number;
  drunk: number;
  /** The cards of this go so far, for everyone watching. */
  cards: Card[];
  /** How the card turned last went, while the driver sees it. */
  outcome: Outcome | null;
}

/**
 * The driver's ride itself, cards still in the deck included, kept in the room's state after every
 * answer. A driver who reloads (or whose phone restarts) carries on from here instead of starting
 * the ride again on new cards. `decks`: fresh daily decks used so far (the daily ride's next one).
 */
export type RideRun = { kind: 'classic'; s: RideState; decks: number } | { kind: 'board'; s: BoardState };

export interface RideOnline {
  drive: RideSetup;
  /** The daily challenge's day, or null. */
  day: string | null;
  progress: RideProgress | null;
  /** Null until the first answer. Older rooms' states have none (undefined). */
  run?: RideRun | null;
  stats: RideStats | null;
}

export interface BusShared<M extends MainLike = MainLike> {
  main: M | null;
  pyr: PyrOnline | null;
  ride: RideOnline | null;
}

const PART_ONE = ['intro', 'turn', 'done'];

/**
 * The host takes a player who left the room (or was removed) out of the game: their seat and cards
 * go, part 1 carries on with whoever is next, the pyramid with everyone else's hands, a tiebreaker
 * without them. A driver who left keeps the ride (the host can end it). Players whose phone is only
 * offline keep their seat; this is for players who are gone.
 */
export function dropSeat<M extends MainSeats>(s: BusShared<M>, id: string): BusShared<M> {
  const m = s.main;
  if (!m) return s;
  const k = m.seats.findIndex((x) => x.player.id === id);
  const tied = m.tied.filter((p) => p.id !== id);
  if (k < 0 && tied.length === m.tied.length) return s;
  const seats = k < 0 ? m.seats : m.seats.filter((_, i) => i !== k);
  let main: M = { ...m, seats, tied };
  if (k >= 0 && PART_ONE.includes(m.stage) && m.stage !== 'done' && seats.length) {
    // Their turn (answered or not) goes to whoever sat after them; before them, the count moves up.
    let turn = k < m.turn ? m.turn - 1 : m.turn;
    let { round, stage } = m;
    const reveal = k === m.turn ? null : m.reveal;
    if (turn >= seats.length) {
      turn = 0;
      const last = round + 1 >= (m.risky ? 5 : 4);
      stage = last ? 'done' : 'turn';
      round = last ? round : round + 1;
    }
    main = { ...main, turn, round, stage, reveal };
  }
  // A tiebreaker down to one player: that one drives.
  if (m.stage === 'tiebreak' && tied.length === 1) main = { ...main, stage: 'driver', driver: tied[0], tied: [] };
  const pyr = s.pyr && k >= 0 && s.pyr.hands.length === m.seats.length
    ? { ...s.pyr, hands: s.pyr.hands.filter((_, i) => i !== k), gave: s.pyr.gave.filter((_, i) => i !== k), laid: s.pyr.laid.map((l) => l.filter((_, i) => i !== k)) }
    : s.pyr;
  return { ...s, main, pyr };
}

/**
 * Host: who has left the room since the last member list. A phone that is only offline (locked,
 * reloading, no signal) stays in the list and keeps its seat; only a player gone from the list has
 * left (or was removed). Null: a list without the host itself, the room starting or closing.
 */
export function leftRoom(seen: ReadonlySet<string>, members: { id: string }[], myId: string): { gone: string[]; here: Set<string> } | null {
  const here = new Set(members.map((m) => m.id));
  if (!here.has(myId)) return null;
  return { gone: [...seen].filter((id) => !here.has(id)), here };
}

export function startPyrOnline(hands: Card[][], deck: Card[], rows: number, sipMode: SipMode): PyrOnline {
  const { cards, toppedUp } = buildPyramid(deck, rows);
  return { rows, sipMode, cards, toppedUp, flips: 0, hands, laid: [], gave: hands.map(() => 0), over: false };
}

/** The host turns the next card (also how a card nobody lays on is passed by). Only from `flips`: a second tap does nothing. */
export function revealNext(g: PyrOnline, flips: number): PyrOnline | null {
  if (g.over || g.flips !== flips || g.flips >= g.cards.length) return null;
  return { ...g, flips: g.flips + 1, laid: [...g.laid, g.hands.map(() => [])] };
}

/** A seat lays one of its cards on the card turned last: only the same value, and only once. */
export function layCard(g: PyrOnline, seat: number, index: number): PyrOnline | null {
  const on = g.flips - 1;
  const card = g.hands[seat]?.[index];
  if (g.over || on < 0 || !card || card.value !== g.cards[on].value) return null;
  const sips = rowSips(rowOfFlip(on, g.rows), g.sipMode);
  return {
    ...g,
    hands: g.hands.map((h, i) => (i === seat ? h.filter((_, j) => j !== index) : h)),
    laid: g.laid.map((l, k) => (k === on ? l.map((x, i) => (i === seat ? [...x, card] : x)) : l)),
    gave: g.gave.map((n, i) => (i === seat ? n + sips : n)),
  };
}

/** The ride a phone carries on with when it opens mid-ride (after a reload), or null: start one. */
export const resumeOf = (ride: RideOnline | null | undefined): RideRun | null => (ride?.run && !ride.stats ? ride.run : null);

export const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const CLASSIC_GUESSES: Guess[] = [
  { q: 'color', color: 'red' },
  { q: 'color', color: 'black' },
  { q: 'higher-lower', dir: 'higher' },
  { q: 'higher-lower', dir: 'lower' },
  { q: 'inside-outside', where: 'inside' },
  { q: 'inside-outside', where: 'outside' },
  { q: 'have-it', has: true },
  { q: 'have-it', has: false },
  ...SUITS.map((suit): Guess => ({ q: 'suit', suit })),
];
const BOARD_GUESSES = CLASSIC_GUESSES.filter((g): g is Guess & { q: 'color' | 'higher-lower' } => g.q === 'color' || g.q === 'higher-lower');

/**
 * Is `next` the driver's ride one answer on from `cur` (or the same)? The host checks it by playing
 * every possible answer on its own copy, so a driver's phone can't rewrite the cards, skip a miss or
 * undo sips. Only a fresh deck can't be replayed (the old one ran out): then the counts must move on
 * by exactly one card.
 */
export function rideMove(drive: RideSetup, cur: RideRun | null | undefined, next: RideRun | null | undefined): boolean {
  if (!next) return !cur;
  if (next.kind !== (drive.road === 'classic' ? 'classic' : 'board')) return false;
  if (cur && same(cur, next)) return true;
  const n = next.s;
  // The ride's first state, sent as the bus sets off: nothing turned, nothing drunk.
  if (!cur && n.drawn === 0) return n.attempt === 1 && n.drunk === 0 && !n.done && (next.kind === 'classic' ? !next.s.streak.length && next.decks === 0 : !next.s.path.length);
  if (cur && cur.kind !== next.kind) return false;
  const was = cur?.s;
  // One card more, never fewer sips or attempts, never finished twice.
  const counts =
    n.drawn === (was?.drawn ?? 0) + 1 &&
    n.drunk >= (was?.drunk ?? 0) &&
    n.attempt >= (was?.attempt ?? 1) &&
    n.attempt <= (was?.attempt ?? 1) + 1 &&
    !was?.done;
  if (!counts) return false;
  const ids = drive.ride?.questions ?? classicQuestions(drive.length);
  // A first answer whose starting state never reached the host: nothing to replay it on.
  if (!cur) return next.kind === 'classic' ? next.s.streak.length <= 1 && (!next.s.done || ids.length === 1) : next.s.path.length <= 1 && !next.s.done;
  if (cur.kind === 'classic' && next.kind === 'classic') {
    if (next.decks !== cur.decks && next.decks !== cur.decks + 1) return false;
    if (!cur.s.deck.length) return true;
    const q = ids[cur.s.streak.length];
    return next.decks === cur.decks && CLASSIC_GUESSES.some((g) => g.q === q && same(answerRide(cur.s, g, ids.length, undefined, drive.ride?.onWrong).state, next.s));
  }
  if (cur.kind === 'board' && next.kind === 'board') {
    // A miss with the deck nearly gone covers the cards from a fresh one: counts only.
    if (cur.s.deck.length < cur.s.rows.length) return true;
    return allowedSlots(cur.s).some((slot) => BOARD_GUESSES.some((g) => same(answerBoard(cur.s, slot, g)?.state, next.s)));
  }
  return false;
}

/**
 * The host takes a guest's new state only if it is one move that guest may make: laying one of
 * their own cards in the pyramid, or, as the bus driver, telling how their ride goes. Part 1, the
 * tiebreaker, turning cards and choosing the road are the host's.
 */
/**
 * Rooms: a card laid while the host's state had moved on (someone else laid one at the same moment,
 * or the host turned the next card), laid on the current state: the same card from the same hand on
 * the same turned card. Null when that no longer fits. On the bus (someone left the room meanwhile)
 * the driver's ride goes on the current state as it is: guestMove still checks it.
 */
export function rebaseLay<M extends MainLike>(cur: BusShared<M>, base: BusShared<M>, next: BusShared<M>, fromId: string): BusShared<M> | null {
  if (cur.ride && base.ride && next.ride) return { ...cur, ride: next.ride };
  if (!cur.main || !cur.pyr || !base.pyr || !next.pyr || !same(cur.main, base.main) || !same(cur.ride, base.ride) || cur.pyr.flips !== base.pyr.flips) return null;
  const seat = cur.main.seats.findIndex((x) => x.player.id === fromId);
  if (seat < 0) return null;
  const i = base.pyr.hands[seat].findIndex((_, j) => same(layCard(base.pyr!, seat, j), next.pyr));
  if (i < 0 || !same(base.pyr.hands[seat], cur.pyr.hands[seat])) return null;
  const pyr = layCard(cur.pyr, seat, i);
  return pyr ? { ...cur, pyr } : null;
}

export function guestMove<M extends MainLike>(cur: BusShared<M>, next: BusShared<M>, fromId: string): boolean {
  if (!cur.main || !same(cur.main, next.main)) return false;
  // The pyramid: one of their own cards, on the card turned last.
  if (cur.pyr && next.pyr && same(cur.ride, next.ride)) {
    const seat = cur.main.seats.findIndex((x) => x.player.id === fromId);
    if (seat < 0) return false;
    return cur.pyr.hands[seat].some((_, i) => same(layCard(cur.pyr!, seat, i), next.pyr));
  }
  // The bus: the driver's own ride, one answer at a time, until it has ended.
  if (cur.ride && next.ride && same(cur.pyr, next.pyr)) {
    if (cur.main.driver?.id !== fromId || cur.ride.stats) return false;
    if (!same(cur.ride.drive, next.ride.drive) || cur.ride.day !== next.ride.day) return false;
    if (!rideMove(cur.ride.drive, cur.ride.run, next.ride.run)) return false;
    // Arriving: only a ride that is done, with its own numbers.
    if (!next.ride.stats) return true;
    const run = next.ride.run;
    // A driver on an older app keeps no ride in the room: its word, as before.
    if (cur.ride.run == null && run == null) return true;
    return !!run?.s.done && same(cur.ride.run, run) && same(next.ride.stats, { attempt: run.s.attempt, drunk: run.s.drunk, drawn: run.s.drawn });
  }
  return false;
}

/** A card a phone may not see: only that it's there (no real card has value 0). */
const HIDDEN: Card = Object.freeze({ value: 0, suit: 'spades' });
const hidden = (cards: readonly Card[]) => cards.map(() => HIDDEN);

/**
 * What phone `id` is sent of the room's state: part 1's deck, the pyramid's unturned cards and the
 * ride's cards still face down are blanked. The driver gets their own ride as it is (their phone
 * deals it); everyone else only what has been turned.
 */
export function hideBus<M extends MainLike>(s: BusShared<M>, id: string): BusShared<M> {
  const main = s.main && 'deck' in s.main && Array.isArray((s.main as { deck?: unknown }).deck) ? { ...s.main, deck: hidden((s.main as unknown as { deck: Card[] }).deck) } : s.main;
  const pyr = s.pyr && { ...s.pyr, cards: s.pyr.cards.map((c, i) => (i < s.pyr!.flips ? c : HIDDEN)) };
  const run = s.ride?.run;
  const driving = s.main?.driver?.id === id;
  const hideRun = (r: RideRun): RideRun =>
    r.kind === 'classic'
      ? { ...r, s: { ...r.s, deck: hidden(r.s.deck) } }
      : { ...r, s: { ...r.s, deck: hidden(r.s.deck), cards: r.s.cards.map((row, i) => row.map((c, j) => (r.s.up[i]?.[j] ? c : HIDDEN))) } };
  const ride = s.ride && run && !driving ? { ...s.ride, run: hideRun(run) } : s.ride;
  return { main, pyr, ride };
}
