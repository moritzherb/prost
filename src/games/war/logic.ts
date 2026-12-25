// War for two on one phone: both flip their top card, the higher one takes both.
// Approved rules (docs/PHASE3_PLAN.md, Q12): 26 cards each, Ace high and 2 low, a tie starts a war
// (three cards face down and one face up each), the winner of a battle takes every card in it, won
// cards are reused once a player's pile runs out, and a player who can't put down a whole war loses.
import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';

export type Side = 0 | 1;

/** Cards each player puts face down in a war, before the face-up one. */
export const WAR_DOWN = 3;

export interface War {
  /** Face-down piles; [0] is the top card. */
  piles: [Card[], Card[]];
  /** Cards won so far, reused (shuffled) when the pile is empty. */
  won: [Card[], Card[]];
  /** The face-up card of each player in this battle (or the war step of it). */
  face: [Card | null, Card | null];
  /** Every other card at stake: face-up cards of earlier ties and the face-down war cards. */
  pot: Card[];
  /** Ties in the battle so far (0: a plain battle). */
  wars: number;
  /** Both cards are up and compared: the next flip starts the next battle (or war step). */
  done: boolean;
  /** Who took the cards when done; null after a tie. */
  taker: Side | null;
  /** How many cards the taker got (0 until a battle is decided). */
  stake: number;
  /** Battles that ended with someone taking the cards. */
  battles: number;
  /** Who won the game: the one with all 52 cards, or the one left when the other can't finish a war. */
  winner: Side | 'draw' | null;
}

export function newWar(deck: Card[] = shuffle(newDeck())): War {
  const half = deck.length / 2;
  return { piles: [deck.slice(0, half), deck.slice(half)], won: [[], []], face: [null, null], pot: [], wars: 0, done: false, taker: null, stake: 0, battles: 0, winner: null };
}

/** Cards a player still has (pile and winnings), not counting what is on the table. */
export const held = (g: War, s: Side) => g.piles[s].length + g.won[s].length;

const other = (s: Side): Side => (s === 0 ? 1 : 0);

/** The player's top card; an empty pile is first refilled from the shuffled winnings. */
function draw(g: War, s: Side): Card {
  if (!g.piles[s].length) {
    g.piles[s] = shuffle(g.won[s]);
    g.won[s] = [];
  }
  return g.piles[s].shift()!;
}

/** Does this player still have a card to turn over (or a war to lay down)? */
export function canFlip(g: War, s: Side) {
  if (g.winner != null) return false;
  if (!g.done && g.face[s]) return false;
  return held(g, s) >= (g.wars > 0 ? WAR_DOWN + 1 : 1);
}

/** One player turns their card over (in a war: three face down first). Both up: the battle is decided. */
export function flip(prev: War, s: Side): War {
  if (!canFlip(prev, s)) return prev;
  const g: War = { ...prev, piles: [[...prev.piles[0]], [...prev.piles[1]]], won: [[...prev.won[0]], [...prev.won[1]]], face: [...prev.face], pot: [...prev.pot] };
  if (g.done) {
    g.face = [null, null];
    g.done = false;
    g.taker = null;
    g.stake = 0;
  }
  if (g.wars > 0) for (let i = 0; i < WAR_DOWN; i++) g.pot.push(draw(g, s));
  g.face[s] = draw(g, s);
  const [a, b] = g.face;
  if (!a || !b) return g;

  g.done = true;
  if (a.value !== b.value) {
    const t: Side = a.value > b.value ? 0 : 1;
    g.stake = g.pot.length + 2;
    g.won[t].push(...g.pot, a, b);
    g.pot = [];
    g.wars = 0;
    g.taker = t;
    g.battles += 1;
    if (held(g, other(t)) === 0) g.winner = t;
    return g;
  }
  // A tie: both cards stay at stake and a war follows. Whoever can't lay one down has lost.
  g.pot.push(a, b);
  g.wars += 1;
  const short = ([0, 1] as Side[]).filter((x) => held(g, x) < WAR_DOWN + 1);
  if (short.length === 1) g.winner = other(short[0]);
  else if (short.length === 2) g.winner = held(g, 0) === held(g, 1) ? 'draw' : held(g, 0) > held(g, 1) ? 0 : 1;
  return g;
}

/** "Flip for both": one flip for each player who still has to flip. */
export function flipBoth(g: War): War {
  const h = canFlip(g, 0) ? flip(g, 0) : g;
  // Player 1 had already flipped: player 0's card decided the battle.
  return h.done && h !== g ? h : flip(h, 1);
}

/** Every card is somewhere: 52 in all (a self-check used by the tests). */
export const total = (g: War) => held(g, 0) + held(g, 1) + g.pot.length + (g.done ? 0 : (g.face[0] ? 1 : 0) + (g.face[1] ? 1 : 0));
