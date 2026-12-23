import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';

/*
 * Trash – rules
 * - Two players. Each gets a row of face-down cards: slot 1 (Ace) to 10, five on top, five below.
 * - The player who isn't dealing starts. Take the top card of the stock, or the top of the
 *   discard pile if you can use it.
 * - A card goes face up into its own slot (Ace = 1 … 10) if that slot is still face down; the card
 *   that lay there is picked up and played the same way, and so on.
 * - A Jack is wild: it goes into any face-down slot you like. Queens and Kings are useless.
 * - A Jack lying face up in a slot can be swapped for that slot's real card: put the card there,
 *   take the Jack back and play it again.
 * - A card you can't use (its slot is already face up, or Q/K) goes on the discard pile and the
 *   turn passes.
 * - Whoever turns all their slots face up first wins the round. Next round the winner gets one
 *   card fewer and deals, so the loser starts. Whoever wins a round with a single card wins the game.
 */

export const START_SIZE = 10;
export type Who = 0 | 1;

/** How a game is played (Premium may change it, premium.ts). */
export interface TrashRules {
  /** Slots each at the start (the starting setup). */
  start: number;
  /** Jacks: wild (and can be swapped back), wild but stay where they're put, or dead cards. */
  jack: 'wild' | 'keep' | 'dead';
  /** Kings: dead cards (classic) or wild like the Jacks. */
  kings: 'dead' | 'wild';
  /** Speed: a round won costs two slots. Chaos: a tossed Queen turns the other side's highest face-up card back down. */
  mode: 'classic' | 'speed' | 'chaos';
}
export const CLASSIC_TRASH: TrashRules = { start: START_SIZE, jack: 'wild', kings: 'dead', mode: 'classic' };

/** Is this card wild under these rules? */
const wild = (card: Card, r: TrashRules = CLASSIC_TRASH) => (card.value === 11 && r.jack !== 'dead') || (card.value === 13 && r.kings === 'wild');

export interface Slot {
  card: Card;
  up: boolean;
}

export interface Game {
  /** How many cards each player plays this round. */
  sizes: [number, number];
  sides: [Slot[], Slot[]];
  stock: Card[];
  /** Top card last. */
  discard: Card[];
  dealer: Who;
  turn: Who;
  /** The card the player whose turn it is holds right now. */
  hand: Card | null;
  phase: 'draw' | 'place' | 'round-over' | 'game-over';
  winner: Who | null;
  round: number;
  /** The rules played (absent: the classic ones). */
  rules?: TrashRules;
}

const other = (w: Who): Who => (w === 0 ? 1 : 0);

/** Where a card belongs: 0-based slot, 'wild' for a Jack, null for a Queen or King. */
export function slotFor(card: Card, rules?: TrashRules): number | 'wild' | null {
  if (card.value === 14) return 0;
  if (card.value <= 10) return card.value - 1;
  if (wild(card, rules)) return 'wild';
  return null;
}

/** Does the card go into a face-down slot of this player? */
export function fitsDown(g: Game, who: Who, card: Card) {
  const slots = g.sides[who];
  const at = slotFor(card, g.rules);
  if (at === 'wild') return slots.some((s) => !s.up);
  return at != null && at < slots.length && !slots[at].up;
}

/** Is a Jack lying face up in this card's slot, ready to be swapped for it? */
export function swapsJack(g: Game, who: Who, card: Card) {
  const at = slotFor(card, g.rules);
  if (typeof at !== 'number' || g.rules?.jack === 'keep') return false;
  const slot = g.sides[who][at];
  return !!slot && slot.up && wild(slot.card, g.rules);
}

/** Can this player put the card down (into a face-down slot, or in place of a Jack)? */
export function usable(g: Game, who: Who, card: Card) {
  return fitsDown(g, who, card) || swapsJack(g, who, card);
}

/** Deal a round: the dealer gives the other player the first card, then takes turns. */
export function deal(sizes: [number, number], dealer: Who, round = 1, deck: Card[] = shuffle(newDeck())): Game {
  const cards = [...deck];
  const sides: [Slot[], Slot[]] = [[], []];
  const first = other(dealer);
  for (let i = 0; i < Math.max(...sizes); i++) {
    for (const who of [first, dealer]) if (i < sizes[who]) sides[who].push({ card: cards.shift()!, up: false });
  }
  return { sizes, sides, stock: cards, discard: [], dealer, turn: first, hand: null, phase: 'draw', winner: null, round };
}

export function newGame(dealer: Who, deck?: Card[], rules?: TrashRules): Game {
  const n = rules?.start ?? START_SIZE;
  const g = deal([n, n], dealer, 1, deck);
  return rules ? { ...g, rules } : g;
}

/** Take the top card of the stock (reshuffling the discard pile, all but its top card, if the stock is empty). */
export function draw(g: Game, rand: <T>(items: readonly T[]) => T[] = shuffle): Game {
  if (g.phase !== 'draw') return g;
  let { stock, discard } = g;
  if (!stock.length) {
    stock = rand(discard.slice(0, -1));
    discard = discard.slice(-1);
  }
  const [card, ...rest] = stock;
  if (!card) return g;
  return { ...g, stock: rest, discard, hand: card, phase: 'place' };
}

/** Take the top of the discard pile – only if you can use it. */
export function takeDiscard(g: Game): Game {
  const top = g.discard.at(-1);
  if (g.phase !== 'draw' || !top || !usable(g, g.turn, top)) return g;
  return { ...g, discard: g.discard.slice(0, -1), hand: top, phase: 'place' };
}

/**
 * Put the held card into its slot (a Jack into the chosen slot) and pick up what lay there:
 * the face-down card, or the Jack it replaces.
 */
export function place(g: Game, chosen?: number): Game {
  const card = g.hand;
  if (g.phase !== 'place' || !card || !usable(g, g.turn, card)) return g;
  const at = slotFor(card, g.rules) === 'wild' ? chosen : (slotFor(card, g.rules) as number);
  const slots = g.sides[g.turn];
  if (at == null || at < 0 || at >= slots.length) return g;
  if (slots[at].up && !(!wild(card, g.rules) && swapsJack(g, g.turn, card))) return g;
  const picked = slots[at].card;
  const mine = slots.map((s, i) => (i === at ? { card, up: true } : s));
  const sides: [Slot[], Slot[]] = g.turn === 0 ? [mine, g.sides[1]] : [g.sides[0], mine];
  if (mine.every((s) => s.up)) {
    // Round won. Winning with the last single card wins the game.
    const last = g.sizes[g.turn] === 1;
    return { ...g, sides, hand: null, discard: [...g.discard, picked], phase: last ? 'game-over' : 'round-over', winner: g.turn };
  }
  return { ...g, sides, hand: picked };
}

/**
 * The held card goes on the discard pile and it's the other player's turn. Only if it fits no
 * face-down slot (swapping it for a Jack is allowed, not a must).
 */
export function toss(g: Game): Game {
  if (g.phase !== 'place' || !g.hand || fitsDown(g, g.turn, g.hand)) return g;
  const next = { ...g, discard: [...g.discard, g.hand], hand: null, turn: other(g.turn), phase: 'draw' as const };
  if (g.rules?.mode !== 'chaos' || g.hand.value !== 12) return next;
  // Chaos: the other side's highest face-up card goes back face down.
  const them = g.sides[other(g.turn)];
  const at = them.map((s) => s.up).lastIndexOf(true);
  if (at < 0) return next;
  const flipped = them.map((s, i) => (i === at ? { ...s, up: false } : s));
  return { ...next, sides: g.turn === 0 ? [g.sides[0], flipped] : [flipped, g.sides[1]] };
}

/** Next round: the winner gets one card fewer and deals, so the loser starts. */
export function nextRound(g: Game, deck?: Card[]): Game {
  if (g.phase !== 'round-over' || g.winner == null) return g;
  const sizes: [number, number] = [...g.sizes];
  sizes[g.winner] = Math.max(1, sizes[g.winner] - (g.rules?.mode === 'speed' ? 2 : 1));
  const next = deal(sizes, g.winner, g.round + 1, deck);
  return g.rules ? { ...next, rules: g.rules } : next;
}

export const faceDown = (g: Game, who: Who) => g.sides[who].filter((s) => !s.up).length;

/** A move by the player whose turn it is (on two phones the host makes it, with these same checks). */
export type Move = { k: 'draw' } | { k: 'take' } | { k: 'place'; at?: number; take?: boolean } | { k: 'toss' } | { k: 'next' };

/** The move made, or `g` itself when it isn't allowed. `take`: the discard pile's top, straight into a slot. */
export function applyMove(g: Game, m: Move, rand?: <T>(items: readonly T[]) => T[]): Game {
  switch (m?.k) {
    case 'draw':
      return draw(g, rand);
    case 'take':
      return takeDiscard(g);
    case 'place': {
      const base = m.take ? takeDiscard(g) : g;
      if (m.take && base === g) return g;
      const next = place(base, typeof m.at === 'number' ? m.at : undefined);
      return next === base ? g : next;
    }
    case 'toss':
      return toss(g);
    case 'next':
      return nextRound(g);
    default:
      return g;
  }
}
