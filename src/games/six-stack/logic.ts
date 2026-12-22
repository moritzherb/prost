// Six Stack (Sechserstapel, was James Bond), approved as Q18. Two players race at the same time.
// - 4 cards go face down in the middle; the other 48 are split, 24 each, as six piles of four.
// - On the start both players turn over two middle cards each: four face up.
// - You hold one of your piles at a time (Q18) and can switch to another of your piles.
// - Swap a card of the pile you hold with a middle card, as fast as you can; the other player may
//   be after the same card (the host phone decides who was first).
// - Four of a kind in a pile: it goes face up and is done.
// - The first to finish all six piles calls Six Stack and wins.
// Played in a room (net/hosted.ts): the host holds this state; each phone sees only `viewFor`.
import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';
import { isCard, sameCard, seatOf, type Seat } from '../hands/seats';

export const PLAYERS = 2;
export const PILES = 6;
export const SIZE = 4;

export interface Game {
  seats: Seat[];
  /** Per seat, six piles of four. */
  piles: Card[][][];
  /** Per seat, the pile in their hand. */
  held: number[];
  middle: Card[];
  phase: 'ready' | 'play' | 'over';
  ready: boolean[];
  winner: number | null;
}

export type Action = { k: 'start'; seats: Seat[] } | { k: 'ready' } | { k: 'hold'; pile: number } | { k: 'swap'; mine: Card; theirs: Card } | { k: 'again' };

export const isDone = (pile: Card[]) => pile.length === SIZE && pile.every((c) => c.value === pile[0].value);

export function newGame(seats: Seat[], deck: Card[] = shuffle(newDeck())): Game {
  const middle = deck.slice(0, SIZE);
  const piles = seats.map((_, s) => Array.from({ length: PILES }, (_, p) => deck.slice(SIZE + (s * PILES + p) * SIZE, SIZE + (s * PILES + p + 1) * SIZE)));
  const g: Game = { seats, piles, held: seats.map(() => 0), middle, phase: 'ready', ready: seats.map(() => false), winner: null };
  // A pile dealt as four of a kind is done from the start; hold the first one that isn't.
  return { ...g, held: seats.map((_, s) => firstOpen(piles[s], 0)) };
}

/** The first pile from `from` on (going round) that isn't done yet. */
function firstOpen(piles: Card[][], from: number) {
  for (let i = 0; i < PILES; i++) if (!isDone(piles[(from + i) % PILES])) return (from + i) % PILES;
  return from;
}

function swap(g: Game, s: number, mine: Card, theirs: Card): Game | null {
  const pile = g.piles[s][g.held[s]];
  const i = pile.findIndex((c) => sameCard(c, mine));
  const j = g.middle.findIndex((c) => sameCard(c, theirs));
  if (i < 0 || j < 0 || isDone(pile)) return null;
  const nextPile = pile.map((c, k) => (k === i ? theirs : c));
  const middle = g.middle.map((c, k) => (k === j ? mine : c));
  const mineNow = g.piles[s].map((p, k) => (k === g.held[s] ? nextPile : p));
  const piles = g.piles.map((p, k) => (k === s ? mineNow : p));
  const all = mineNow.every(isDone);
  // A finished pile goes face up; the next open one comes into your hand.
  const held = g.held.map((h, k) => (k === s && isDone(nextPile) && !all ? firstOpen(mineNow, h) : h));
  return { ...g, piles, middle, held, phase: all ? 'over' : g.phase, winner: all ? s : g.winner };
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
  const s = seatOf(g.seats, from);
  if (s < 0 || g.phase === 'over') return null;
  if (a.k === 'ready') {
    if (g.phase !== 'ready' || g.ready[s]) return null;
    const ready = g.ready.map((r, k) => r || k === s);
    return { ...g, ready, phase: ready.every(Boolean) ? 'play' : 'ready' };
  }
  if (a.k === 'hold') {
    const p = a.pile;
    if (!Number.isInteger(p) || p < 0 || p >= PILES || p === g.held[s] || isDone(g.piles[s][p])) return null;
    return { ...g, held: g.held.map((h, k) => (k === s ? p : h)) };
  }
  if (a.k === 'swap') return g.phase === 'play' && isCard(a.mine) && isCard(a.theirs) ? swap(g, s, a.mine, a.theirs) : null;
  return null;
}

/* ---------- What one phone sees ---------- */

export interface View {
  seats: Seat[];
  me: number;
  /** The pile in your hand (only yours, and only that one). */
  hand: Card[];
  held: number;
  /** Per seat and pile: the value of a finished pile (face up), or null while it's face down. */
  done: (number | null)[][];
  /** Face down (null) until both players are ready. */
  middle: (Card | null)[];
  phase: Game['phase'];
  ready: boolean[];
  winner: number | null;
}

export function viewFor(g: Game | null, id: string): View | null {
  if (!g) return null;
  const me = seatOf(g.seats, id);
  return {
    seats: g.seats,
    me,
    hand: me >= 0 && g.phase !== 'ready' ? g.piles[me][g.held[me]] : [],
    held: me >= 0 ? g.held[me] : -1,
    done: g.piles.map((ps) => ps.map((p) => (isDone(p) ? p[0].value : null))),
    middle: g.phase === 'ready' ? g.middle.map(() => null) : g.middle,
    phase: g.phase,
    ready: g.ready,
    winner: g.winner,
  };
}
