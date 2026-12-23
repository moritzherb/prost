import { shuffle } from '../../lib/random';
import { newDeck, type Suit } from '../../lib/cards';

/**
 * Egyptian Rat Screw: everyone plays the top card of their face-down pile into the middle in turn.
 * A face card or an Ace makes the next player answer with one within so many tries; the slap rules
 * win the pile for whoever slaps first. The one who ends up with every card wins.
 */

/** A card: 2–10, J 11, Q 12, K 13, A 14, or a Joker (value 0). */
export interface Card {
  value: number;
  suit: Suit | 'joker';
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

/** How many tries the next player has to answer a face card or an Ace. */
export const TRIES: Record<number, number> = { 11: 1, 12: 2, 13: 3, 14: 4 };

export const isFace = (c: Card) => c.value >= 11;
export const isJoker = (c: Card) => c.suit === 'joker';

/** Why a pile may be slapped ('custom': one of the group's own combinations). */
export type SlapRule = 'joker' | 'double' | 'sandwich' | 'tens' | 'run' | 'marriage' | 'custom';
export const SLAPS = ['joker', 'double', 'sandwich', 'tens', 'run', 'marriage'] as const;
export type ClassicSlap = (typeof SLAPS)[number];

/** A combination of the group's own: a value that slaps on top, or two values on top of each other. */
export type Combo = { kind: 'value'; v: number } | { kind: 'pair'; a: number; b: number };

/** How a game is played (Premium may change it, premium.ts). */
export interface ErsRules {
  slaps: Record<ClassicSlap, boolean>;
  custom: Combo[];
  /** Chaos: a 7 turns the direction round. Survival: a wrong slap costs a life (3), not cards. */
  mode: 'classic' | 'chaos' | 'survival';
}
export const CLASSIC_ERS: ErsRules = { slaps: { joker: true, double: true, sandwich: true, tens: true, run: true, marriage: true }, custom: [], mode: 'classic' };
export const SURVIVAL_LIVES = 3;

export type Entry =
  | { k: 'slap'; by: number; rule: SlapRule; n: number }
  | { k: 'wrong'; by: number; gave: number }
  | { k: 'won'; by: number; n: number }
  | { k: 'out'; by: number };

export interface Game {
  /** Each seat's face-down pile, its top first. */
  piles: Card[][];
  /** The cards played into the middle, the top last. */
  middle: Card[];
  /** Whose turn it is to play. */
  turn: number;
  /** While a face card is being answered: the tries the one on turn still has (0: none on). */
  tries: number;
  /** Who played the face card being answered (wins the pile if the tries run out). */
  challenger: number | null;
  /** The pile is won by the challenge: waiting for this seat to take it (slaps still count). */
  claim: number | null;
  /** Slapped wrongly with no cards left to pay: out of the game. */
  out: boolean[];
  jokers: boolean;
  /** What happened last (for the line under the pile). */
  last: Entry | null;
  winner: number | null;
  /** The rules played (absent: the classic ones). */
  rules?: ErsRules;
  /** Chaos: -1 once a 7 has turned the direction round. */
  dir?: 1 | -1;
  /** Survival: lives left, by seat. */
  lives?: number[];
}

/** All cards dealt out one at a time, starting left of the dealer (seat 0); seat 1 plays first. */
export function newGame(players: number, jokers: boolean, deck: Card[] = shuffle<Card>([...newDeck(), ...(jokers ? [JOKER, JOKER] : [])]), rules?: ErsRules): Game {
  const piles: Card[][] = Array.from({ length: players }, () => []);
  deck.forEach((c, i) => piles[(i + 1) % players].push(c));
  const g: Game = { piles, middle: [], turn: 1 % players, tries: 0, challenger: null, claim: null, out: Array(players).fill(false), jokers, last: null, winner: null };
  if (!rules) return g;
  return { ...g, rules, ...(rules.mode === 'survival' ? { lives: Array<number>(players).fill(SURVIVAL_LIVES) } : {}) };
}

const JOKER: Card = { value: 0, suit: 'joker' };

/** The next seat after `from` that still has cards (or `from` itself if nobody else has any). */
export function nextWithCards(g: Game, from: number): number {
  const n = g.piles.length;
  const dir = g.dir ?? 1;
  for (let k = 1; k <= n; k++) {
    const s = (((from + dir * k) % n) + n) % n;
    if (g.piles[s].length) return s;
  }
  return from;
}

/** The value a card counts for the Tens rule: 2–10 as they are, an Ace 1, faces and Jokers nothing. */
const tenValue = (c: Card) => (isJoker(c) ? null : c.value === 14 ? 1 : c.value <= 10 ? c.value : null);

/** Whether the middle may be slapped now, and why (null: it may not). */
export function slapRule(middle: Card[], rules: ErsRules = CLASSIC_ERS): SlapRule | null {
  const classic = classicSlap(middle, rules.slaps);
  if (classic) return classic;
  const n = middle.length;
  const top = middle[n - 1];
  const below = middle[n - 2];
  for (const c of rules.custom) {
    if (!top || isJoker(top)) break;
    if (c.kind === 'value' && top.value === c.v) return 'custom';
    if (c.kind === 'pair' && below && !isJoker(below) && ((top.value === c.a && below.value === c.b) || (top.value === c.b && below.value === c.a))) return 'custom';
  }
  return null;
}

function classicSlap(middle: Card[], on: Record<ClassicSlap, boolean>): ClassicSlap | null {
  const n = middle.length;
  if (!n) return null;
  const top = middle[n - 1];
  const below = middle[n - 2];
  const third = middle[n - 3];
  if (on.joker && isJoker(top)) return 'joker';
  if (on.double && below && !isJoker(below) && below.value === top.value) return 'double';
  if (on.sandwich && third && !isJoker(third) && third.value === top.value) return 'sandwich';
  const a = tenValue(top);
  if (on.tens && a != null && below) {
    const b = tenValue(below);
    if (b != null && a + b === 10) return 'tens';
    // With a letter card (J, Q, K) between them.
    if (third && below.value >= 11 && below.value <= 13 && !isJoker(below)) {
      const c = tenValue(third);
      if (c != null && a + c === 10) return 'tens';
    }
  }
  if (on.run && n >= 4) {
    const run = middle.slice(-4);
    if (run.every((c) => !isJoker(c))) {
      // 2…A round in a circle: Q, K, A, 2 counts.
      const step = (x: Card, y: Card) => ((y.value - 2 - (x.value - 2) + 13) % 13);
      const steps = [step(run[0], run[1]), step(run[1], run[2]), step(run[2], run[3])];
      if (steps.every((s) => s === 1) || steps.every((s) => s === 12)) return 'run';
    }
  }
  if (on.marriage && below && ((top.value === 12 && below.value === 13) || (top.value === 13 && below.value === 12)) && !isJoker(below)) return 'marriage';
  return null;
}

/** Whoever holds every card (with the middle empty) has won. */
function settle(g: Game): Game {
  const holders = g.piles.map((p, i) => (p.length ? i : -1)).filter((i) => i >= 0);
  if (!g.middle.length && g.claim == null && holders.length === 1) return { ...g, winner: holders[0] };
  return g;
}

/** The player on turn plays the top card of their pile. */
export function play(g: Game, seat: number): Game {
  if (g.winner != null || g.claim != null || (g.lives && g.out[seat]) || seat !== g.turn || !g.piles[seat].length) return g;
  const [card, ...rest] = g.piles[seat];
  const piles = g.piles.map((p, i) => (i === seat ? rest : p));
  const middle = [...g.middle, card];
  // Chaos: a 7 turns the direction round.
  const turned = g.rules?.mode === 'chaos' && card.value === 7 ? { dir: ((g.dir ?? 1) === 1 ? -1 : 1) as 1 | -1 } : {};
  const base = { ...g, ...turned, piles, middle, last: null };
  if (isFace(card)) {
    // A new challenge: the next player answers it.
    const next = nextWithCards(base, seat);
    if (next === seat) return { ...base, tries: 0, challenger: seat, claim: seat };
    return { ...base, turn: next, tries: TRIES[card.value], challenger: seat };
  }
  if (g.challenger != null) {
    const tries = g.tries - 1;
    // Out of tries (or of cards): the one who played the face card wins the pile.
    if (tries <= 0 || !rest.length) return { ...base, tries: 0, claim: g.challenger };
    return { ...base, tries };
  }
  return { ...base, turn: nextWithCards(base, seat) };
}

/** The one the challenge was won for takes the pile (under their own) and leads. */
export function take(g: Game, seat: number): Game {
  if (g.claim !== seat || (g.lives && g.out[seat])) return g;
  return settle(collect(g, seat, { k: 'won', by: seat, n: g.middle.length }));
}

function collect(g: Game, seat: number, last: Entry): Game {
  const piles = g.piles.map((p, i) => (i === seat ? [...p, ...g.middle] : p));
  return { ...g, piles, middle: [], tries: 0, challenger: null, claim: null, turn: seat, last };
}

/** A slap: the pile if it may be slapped now; else every other player gets one of their cards, under
 *  their own pile (or, with none left to pay with, they're out). */
export function slap(g: Game, seat: number): Game {
  if (g.winner != null || g.out[seat]) return g;
  const rule = slapRule(g.middle, g.rules);
  if (rule) return settle(collect(g, seat, { k: 'slap', by: seat, rule, n: g.middle.length }));
  if (g.lives) return survivalMiss(g, seat);
  const pile = g.piles[seat];
  if (!pile.length) return knockOut(g, seat);
  // One card each, round the table from their left, for as long as they have cards.
  const piles = g.piles.map((p) => [...p]);
  const n = g.piles.length;
  let gave = 0;
  for (let k = 1; k < n && piles[seat].length; k++) {
    const to = (seat + k) % n;
    if (g.out[to]) continue;
    piles[to].push(piles[seat].shift()!);
    gave++;
  }
  const rest = piles[seat];
  const next = settle({ ...g, piles, last: { k: 'wrong', by: seat, gave } });
  // Their last card was on turn: the turn moves on.
  if (seat === g.turn && !rest.length && g.claim == null) return { ...next, turn: nextWithCards(next, seat) };
  return next;
}

/** The same game, whatever order its fields came in (one of them may have been sent between phones). */
const canon = (x: unknown): unknown =>
  Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon((x as Record<string, unknown>)[k])])) : x;
const same = (a: Game, b: Game) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/**
 * Rooms: a player's move made on an older state than the host's (two phones at once), made again on
 * the current one. Playing your card or taking the pile: when it's still yours to do. A slap: only
 * when it comes out the same, right or wrong, as when it was made; a slap that lost the race (the
 * pile already went to someone else) is dropped, never a wrong slap. Null: not taken.
 */
export function rebaseMove(cur: Game, base: Game, next: Game, seat: number): Game | null {
  for (const move of [play, take]) {
    const was = move(base, seat);
    if (was !== base && same(was, next)) {
      const now = move(cur, seat);
      return now === cur ? null : now;
    }
  }
  const was = slap(base, seat);
  if (was === base || !same(was, next)) return null;
  if (!!slapRule(base.middle, base.rules) !== !!slapRule(cur.middle, cur.rules)) return null;
  const now = slap(cur, seat);
  return now === cur ? null : now;
}

/** Survival: a wrong slap costs a life; the last one gone, out. */
function survivalMiss(g: Game, seat: number): Game {
  const lives = g.lives!.map((n, i) => (i === seat ? Math.max(0, n - 1) : n));
  if (lives[seat] > 0) return { ...g, lives, last: { k: 'wrong', by: seat, gave: 0 } };
  return knockOut({ ...g, lives }, seat);
}

/** Out of the game: any cards left (Survival) go under the middle. */
function knockOut(g: Game, seat: number): Game {
  const out = g.out.map((o, i) => (i === seat ? true : o));
  let next: Game = { ...g, out, middle: [...g.piles[seat], ...g.middle], piles: g.piles.map((p, i) => (i === seat ? [] : p)), last: { k: 'out', by: seat } };
  // The last one still in wins, and takes every card: nobody is left stuck.
  const inGame = out.flatMap((o, i) => (o ? [] : [i]));
  if (inGame.length <= 1) {
    const w = inGame[0] ?? seat;
    const all = [...next.piles.flat(), ...next.middle];
    return { ...next, piles: next.piles.map((_, i) => (i === w ? all : [])), middle: [], tries: 0, challenger: null, claim: null, turn: w, winner: w };
  }
  // Out is out: their challenge is off, their claim goes to nobody (the pile stays for the next slap or face card).
  if (next.challenger === seat || next.claim === seat) next = { ...next, challenger: null, claim: null, tries: 0 };
  // Nobody still in holds a card: the pile goes to the challenger (or the next one in), so the game goes on.
  if (inGame.every((i) => !next.piles[i].length) && next.claim == null) {
    const to = next.challenger != null && !out[next.challenger] ? next.challenger : inGame[0];
    return { ...next, claim: to, tries: 0, turn: to };
  }
  // The turn is with someone who can play.
  if (next.claim == null && (out[next.turn] || !next.piles[next.turn].length)) next = { ...next, turn: nextWithCards(next, next.turn) };
  return next;
}

export const cardCount = (g: Game) => g.piles.reduce((n, p) => n + p.length, 0) + g.middle.length;

