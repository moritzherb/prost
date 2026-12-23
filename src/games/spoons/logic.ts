// Spoons (Löffel), approved as Q11. 5 to 10 players, each on their own phone.
// - Four cards each. There is one spoon fewer than players.
// - Cards go round at once: the dealer takes from the deck; everyone takes the card passed to
//   them and passes one card on to the left; the last player's cards go on a discard pile, which
//   becomes the deck again when the deck is empty.
// - With four of a kind you may take a spoon (a tap on the spoon row). Once a spoon is gone,
//   everyone may grab one. The host phone decides the order.
// - The player left without a spoon gets a letter; S-P-O-O-N-S (six letters) loses the game.
//   Elimination (option): that player is out instead, and the last one in wins.
// - The dealer moves one on every round.
// Played in a room (net/hosted.ts): the host holds this state; each phone sees only `viewFor`.
import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';
import { isCard, seatOf, without, type Seat } from '../hands/seats';

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 10;
export const HAND = 4;
export const WORD = 'SPOONS';

export type Mode = 'letters' | 'out';

export interface Game {
  seats: Seat[];
  mode: Mode;
  letters: number[];
  out: boolean[];
  dealer: number;
  deck: Card[];
  discard: Card[];
  hands: Card[][];
  /** Cards passed to each player, waiting to be picked up (oldest first). */
  queues: Card[][];
  /** Who holds each spoon (null: still on the table). */
  spoons: (number | null)[];
  phase: 'play' | 'round' | 'over';
  /** The round's player without a spoon. */
  loser: number | null;
  /** Elimination: the last one in. */
  winner: number | null;
  round: number;
}

export type Action = { k: 'start'; seats: Seat[]; mode: Mode } | { k: 'pass'; card: Card } | { k: 'grab' } | { k: 'next' } | { k: 'again' };

export const isFour = (hand: Card[]) => hand.length === HAND && hand.every((c) => c.value === hand[0].value);
const playing = (g: Pick<Game, 'out'>) => g.out.map((o, i) => (o ? -1 : i)).filter((i) => i >= 0);

/** The next player still in, to the left of `s`. */
export function nextIn(g: Pick<Game, 'out'>, s: number) {
  for (let k = 1; k <= g.out.length; k++) {
    const i = (s + k) % g.out.length;
    if (!g.out[i]) return i;
  }
  return s;
}

function deal(g: Omit<Game, 'deck' | 'discard' | 'hands' | 'queues' | 'spoons' | 'phase' | 'loser'>, deck: Card[] = shuffle(newDeck())): Game {
  const hands = g.seats.map(() => [] as Card[]);
  let at = 0;
  for (const s of playing(g)) hands[s] = deck.slice(at, (at += HAND));
  return { ...g, deck: deck.slice(at), discard: [], hands, queues: g.seats.map(() => []), spoons: Array.from({ length: playing(g).length - 1 }, () => null), phase: 'play', loser: null };
}

export const newGame = (seats: Seat[], mode: Mode, deck?: Card[]): Game =>
  deal({ seats, mode, letters: seats.map(() => 0), out: seats.map(() => false), dealer: 0, winner: null, round: 1 }, deck);

/** The card coming to this player: the deck's top for the dealer, else the oldest card passed. */
export const incoming = (g: Game, s: number): Card | undefined => (s === g.dealer ? g.deck[0] : g.queues[s][0]);

function pass(g: Game, s: number, card: Card): Game | null {
  const { deck, discard } = g;
  const inc = s === g.dealer ? deck[0] : g.queues[s][0];
  if (!inc) return null;
  const hand = without([...g.hands[s], inc], card);
  if (!hand) return null;
  const to = nextIn(g, s);
  const queues = g.queues.map((q, i) => (i === s && s !== g.dealer ? q.slice(1) : q));
  if (to !== g.dealer) queues[to] = [...queues[to], card];
  const nextDeck = s === g.dealer ? deck.slice(1) : deck;
  const nextDiscard = to === g.dealer ? [...discard, card] : discard;
  // The deck ran out: the discard pile is shuffled into a new one.
  const refill = !nextDeck.length && nextDiscard.length > 0;
  return {
    ...g,
    deck: refill ? shuffle(nextDiscard) : nextDeck,
    discard: refill ? [] : nextDiscard,
    hands: g.hands.map((h, i) => (i === s ? hand : h)),
    queues,
  };
}

function grab(g: Game, s: number): Game | null {
  const free = g.spoons.indexOf(null);
  if (free < 0 || g.spoons.includes(s)) return null;
  // The first spoon only goes to four of a kind; after that it's a scramble.
  if (g.spoons.every((x) => x === null) && !isFour(g.hands[s])) return null;
  const spoons = g.spoons.map((x, i) => (i === free ? s : x));
  if (spoons.includes(null)) return { ...g, spoons };
  const loser = playing(g).find((i) => !spoons.includes(i))!;
  const letters = g.letters.map((n, i) => (i === loser && g.mode === 'letters' ? n + 1 : n));
  const out = g.out.map((o, i) => o || (i === loser && g.mode === 'out'));
  const left = playing({ out });
  const over = g.mode === 'letters' ? letters[loser] >= WORD.length : left.length <= 1;
  return { ...g, spoons, letters, out, loser, phase: over ? 'over' : 'round', winner: g.mode === 'out' && over ? left[0] : null };
}

export function apply(g: Game | null, a: Action, from: string, host: boolean): Game | null {
  if (!a || typeof a !== 'object') return null;
  if (a.k === 'start') {
    if (!host || (g && g.phase !== 'over')) return null;
    if (!Array.isArray(a.seats) || a.seats.length < MIN_PLAYERS || a.seats.length > MAX_PLAYERS) return null;
    return newGame(a.seats, a.mode === 'out' ? 'out' : 'letters');
  }
  if (!g) return null;
  if (a.k === 'again') return host && g.phase === 'over' ? newGame(g.seats, g.mode) : null;
  if (a.k === 'next') {
    if (!host || g.phase !== 'round') return null;
    return deal({ ...g, dealer: nextIn(g, g.dealer), round: g.round + 1 });
  }
  const s = seatOf(g.seats, from);
  if (s < 0 || g.out[s] || g.phase !== 'play') return null;
  if (a.k === 'pass') return isCard(a.card) ? pass(g, s, a.card) : null;
  if (a.k === 'grab') return grab(g, s);
  return null;
}

/* ---------- What one phone sees ---------- */

export interface View {
  seats: Seat[];
  me: number;
  mode: Mode;
  hand: Card[];
  /** The card coming to you (only yours). */
  incoming: Card | null;
  /** How many cards wait for each player. */
  waiting: number[];
  letters: number[];
  out: boolean[];
  dealer: number;
  spoons: (number | null)[];
  phase: Game['phase'];
  loser: number | null;
  winner: number | null;
  round: number;
}

export function viewFor(g: Game | null, id: string): View | null {
  if (!g) return null;
  const me = seatOf(g.seats, id);
  const mine = me >= 0 && !g.out[me];
  return {
    seats: g.seats,
    me,
    mode: g.mode,
    hand: mine ? g.hands[me] : [],
    incoming: mine ? (incoming(g, me) ?? null) : null,
    waiting: g.queues.map((q, i) => (i === g.dealer ? 0 : q.length)),
    letters: g.letters,
    out: g.out,
    dealer: g.dealer,
    spoons: g.spoons,
    phase: g.phase,
    loser: g.loser,
    winner: g.winner,
    round: g.round,
  };
}
