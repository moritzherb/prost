// 21, the variant from the Phase 3 backlog (not Blackjack). Approved rules (docs/PHASE3_PLAN.md, Q15):
// 3 to 7 players, one of them the dealer. Everyone gets two cards. In turn each other player hits,
// stays or folds; over 21 is bust. Then the dealer turns their two cards and takes more while the
// total is 16 or lower. Closest to 21 without going over wins the round; ties all win; if every
// other player busted or folded, the dealer wins unless bust. J/Q/K count 10; an Ace counts 11
// unless that goes over 21, then 1. First to five round wins wins the game.
//
// Played in a room (net/hosted.ts): the host holds this state; each phone sees only `viewFor`.
import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';
import { seatOf, type Seat } from '../hands/seats';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 7;
export const TARGET = 5;
export const DEALER_STAYS = 17;

export type Status = 'play' | 'stay' | 'fold' | 'bust';

export interface Game {
  seats: Seat[];
  wins: number[];
  /** The dealer's seat this round (moves one to the left every round). */
  dealer: number;
  round: number;
  deck: Card[];
  hands: Card[][];
  status: Status[];
  /** Whose move it is; -1 once the round is over. */
  turn: number;
  /** The round's winners (seat indexes), set when it's over. */
  winners: number[] | null;
  /** Everyone who reached TARGET round wins in that round: the game is over. */
  champions: number[] | null;
}

export type Action = { k: 'start'; seats: Seat[] } | { k: 'hit' } | { k: 'stay' } | { k: 'fold' } | { k: 'next' } | { k: 'again' };

/** The best total: Aces count 11 while that keeps the total at 21 or under. */
export function total(hand: Card[]) {
  let sum = 0;
  let aces = 0;
  for (const c of hand) {
    if (c.value === 14) {
      aces++;
      sum += 11;
    } else sum += Math.min(c.value, 10);
  }
  while (sum > 21 && aces--) sum -= 10;
  return sum;
}

/** The other players in the order they move: starting left of the dealer. */
const order = (g: Pick<Game, 'seats' | 'dealer'>) => Array.from({ length: g.seats.length - 1 }, (_, i) => (g.dealer + 1 + i) % g.seats.length);

function deal(seats: Seat[], wins: number[], dealer: number, round: number): Game {
  const deck = shuffle(newDeck());
  const hands = seats.map(() => [deck.pop()!, deck.pop()!]);
  const g: Game = { seats, wins, dealer, round, deck, hands, status: seats.map(() => 'play'), turn: -1, winners: null, champions: null };
  return advance(g);
}

export function newGame(seats: Seat[], dealer = 0): Game {
  return deal(seats, seats.map(() => 0), dealer % seats.length, 1);
}

/** The next player still to move, or the dealer's turn and the round's end when there's none. */
function advance(g: Game): Game {
  const next = order(g).find((i) => g.status[i] === 'play');
  if (next != null) return { ...g, turn: next };
  return finish(g);
}

/** The dealer plays by the rule, then the round is scored. */
function finish(g: Game): Game {
  const deck = [...g.deck];
  const hands = g.hands.map((h) => [...h]);
  const d = g.dealer;
  while (total(hands[d]) < DEALER_STAYS && deck.length) hands[d].push(deck.pop()!);
  const status = [...g.status];
  status[d] = total(hands[d]) > 21 ? 'bust' : 'stay';
  const live = status.map((s, i) => (s === 'stay' ? i : -1)).filter((i) => i >= 0);
  const best = Math.max(-1, ...live.map((i) => total(hands[i])));
  const winners = live.filter((i) => total(hands[i]) === best);
  const wins = g.wins.map((w, i) => (winners.includes(i) ? w + 1 : w));
  const champs = wins.map((w, i) => (w >= TARGET ? i : -1)).filter((i) => i >= 0);
  return { ...g, deck, hands, status, wins, turn: -1, winners, champions: champs.length ? champs : null };
}

function move(g: Game, k: 'hit' | 'stay' | 'fold'): Game {
  const i = g.turn;
  const status = [...g.status];
  if (k === 'stay' || k === 'fold') {
    status[i] = k;
    return advance({ ...g, status });
  }
  if (!g.deck.length) return g;
  const deck = [...g.deck];
  const hands = g.hands.map((h, j) => (j === i ? [...h, deck.pop()!] : h));
  if (total(hands[i]) > 21) status[i] = 'bust';
  return status[i] === 'play' ? { ...g, deck, hands } : advance({ ...g, deck, hands, status });
}

export function apply(g: Game | null, a: Action, from: string, host: boolean): Game | null {
  if (!a || typeof a !== 'object') return null;
  if (a.k === 'start') {
    if (!host || (g && !g.champions)) return null;
    if (!Array.isArray(a.seats) || a.seats.length < MIN_PLAYERS || a.seats.length > MAX_PLAYERS) return null;
    return newGame(a.seats);
  }
  if (!g) return null;
  const me = seatOf(g.seats, from);
  if (me < 0) return null;
  if (a.k === 'hit' || a.k === 'stay' || a.k === 'fold') return g.turn === me ? move(g, a.k) : null;
  if (a.k === 'next') return g.turn === -1 && !g.champions ? deal(g.seats, g.wins, (g.dealer + 1) % g.seats.length, g.round + 1) : null;
  if (a.k === 'again') return g.champions && host ? newGame(g.seats, (g.dealer + 1) % g.seats.length) : null;
  return null;
}

/* ---------- What one phone sees ---------- */

export interface Other {
  cards: number;
  status: Status;
}

export interface View {
  seats: Seat[];
  /** This phone's seat, -1 when it only watches. */
  me: number;
  wins: number[];
  dealer: number;
  round: number;
  turn: number;
  hand: Card[];
  others: Other[];
  /** Every hand, only once the round is over. */
  shown: Card[][] | null;
  winners: number[] | null;
  champions: number[] | null;
}

export function viewFor(g: Game | null, id: string): View | null {
  if (!g) return null;
  const me = seatOf(g.seats, id);
  const over = g.turn === -1;
  return {
    seats: g.seats,
    me,
    wins: g.wins,
    dealer: g.dealer,
    round: g.round,
    turn: g.turn,
    hand: me >= 0 ? g.hands[me] : [],
    others: g.hands.map((h, i) => ({ cards: h.length, status: g.status[i] })),
    shown: over ? g.hands : null,
    winners: g.winners,
    champions: g.champions,
  };
}
