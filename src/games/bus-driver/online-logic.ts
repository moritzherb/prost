import type { Card } from '../../lib/cards';
import type { Outcome } from './logic';
import type { Player } from '../../state/AppState';
import type { RideStats } from './RideFinish';
import type { RideSetup } from './premium';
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

export interface RideOnline {
  drive: RideSetup;
  /** The daily challenge's day, or null. */
  day: string | null;
  progress: RideProgress | null;
  stats: RideStats | null;
}

export interface BusShared<M extends MainLike = MainLike> {
  main: M | null;
  pyr: PyrOnline | null;
  ride: RideOnline | null;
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

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * The host takes a guest's new state only if it is one move that guest may make: laying one of
 * their own cards in the pyramid, or, as the bus driver, telling how their ride goes. Part 1, the
 * tiebreaker, turning cards and choosing the road are the host's.
 */
export function guestMove<M extends MainLike>(cur: BusShared<M>, next: BusShared<M>, fromId: string): boolean {
  if (!cur.main || !same(cur.main, next.main)) return false;
  // The pyramid: one of their own cards, on the card turned last.
  if (cur.pyr && next.pyr && same(cur.ride, next.ride)) {
    const seat = cur.main.seats.findIndex((x) => x.player.id === fromId);
    if (seat < 0) return false;
    return cur.pyr.hands[seat].some((_, i) => same(layCard(cur.pyr!, seat, i), next.pyr));
  }
  // The bus: the driver's own ride, until it has ended.
  if (cur.ride && next.ride && same(cur.pyr, next.pyr)) {
    if (cur.main.driver?.id !== fromId || cur.ride.stats) return false;
    return same(cur.ride.drive, next.ride.drive) && cur.ride.day === next.ride.day;
  }
  return false;
}
