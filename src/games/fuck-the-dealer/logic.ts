import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';

/** Values from 2 to Ace (14), the order of the piles in the middle. */
export const VALUES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

/** Sips the dealer saves up when the card is guessed on the first or second try. */
export const FIRST_TRY_SIPS = 6;
export const SECOND_TRY_SIPS = 3;
/** Misses in a row before the deck moves on to the next dealer. */
export const MISSES_TO_PASS = 3;

export type Outcome = 'first' | 'second' | 'miss';

/** How a game is played (Premium may change it, premium.ts); the classic game by default. */
export interface FtdRules {
  /** The values from lowest to highest (higher and lower follow it). */
  order: number[];
  /** Misses in a row before the deck moves on (reverse: right guesses in a row). */
  misses: number;
  /** Saved up for a card guessed on the first and on the second try. */
  first: number;
  second: number;
  /** Classic; reverse (misses fill the pot the dealer hands out); survival (a card missed twice costs a life). */
  mode: 'classic' | 'reverse' | 'survival';
  /** Sips, or points (no drinking: the dealer takes penalty points). */
  scoring: 'sips' | 'points';
  /** House rules shown with each result (typed by the group; may be empty). */
  onRight: string;
  onWrong: string;
}

export const CLASSIC_FTD: FtdRules = { order: VALUES, misses: MISSES_TO_PASS, first: FIRST_TRY_SIPS, second: SECOND_TRY_SIPS, mode: 'classic', scoring: 'sips', onRight: '', onWrong: '' };
export const SURVIVAL_LIVES = 3;
/** With custom rules, the most the dealer's pot holds (a long run could fill it without end, 2.12). */
export const POT_MAX = 10;
export const rulesOf = (g: Pick<Game, 'rules'>) => g.rules ?? CLASSIC_FTD;
/** Where a value stands in the order played. */
const rankIn = (g: Pick<Game, 'rules'>, v: number) => rulesOf(g).order.indexOf(v);

export interface Result {
  card: Card;
  outcome: Outcome;
  /** Sips the dealer saves up for this card. */
  sips: number;
}

export interface Game {
  /** deck[0] is the card the dealer is looking at. */
  deck: Card[];
  /** The middle: one pile per value, piles[0] = the 2s … piles[12] = the Aces. */
  piles: Card[][];
  /** Index into the players (seat order: the next index sits to the left). */
  dealer: number;
  guesser: number;
  /** The guesser's wrong first guess; set while they get their second chance. */
  firstGuess: number | null;
  /** How the current card ended, until the next player is up. */
  result: Result | null;
  /** Players in a row who didn't get their card. */
  misses: number;
  /** Sips the dealer has saved up; drunk all at once when they lose the deck. */
  saved: number;
  /** Set when the deck has just moved on: who had it and how much they drink now. */
  handover: { dealer: number; sips: number; /** Reverse: the dealer hands these out instead of drinking them. */ gives?: boolean } | null;
  /** Sips each player drank as dealer, by player index (for the end screen). */
  drank: number[];
  over: boolean;
  /** The rules played (absent in games from before they could change: the classic ones). */
  rules?: FtdRules;
  /** Survival: lives left, by player index. */
  lives?: number[];
}

/** The next seat to the left that isn't the dealer. */
export function nextGuesser(from: number, dealer: number, players: number, out: (i: number) => boolean = () => false) {
  let i = from;
  for (let k = 0; k < players; k++) {
    i = (i + 1) % players;
    if (i !== dealer && !out(i)) return i;
  }
  return (from + 1) % players;
}

/** Survival: who is out (no lives left). */
export const outOf = (g: Pick<Game, 'lives'>) => (i: number) => !!g.lives && g.lives[i] <= 0;

export function newGame(players: number, dealer: number, deck: Card[] = shuffle(newDeck()), rules?: FtdRules): Game {
  return {
    ...(rules ? { rules } : {}),
    ...(rules?.mode === 'survival' ? { lives: Array<number>(players).fill(SURVIVAL_LIVES) } : {}),
    deck,
    piles: VALUES.map(() => []),
    dealer,
    guesser: nextGuesser(dealer, dealer, players),
    firstGuess: null,
    result: null,
    misses: 0,
    saved: 0,
    handover: null,
    drank: Array<number>(players).fill(0),
    over: false,
  };
}

/** Where the dealer's card lies compared to a guess. */
export function direction(guess: number, actual: number, order: number[] = VALUES): 'higher' | 'lower' | 'right' {
  return actual === guess ? 'right' : order.indexOf(actual) > order.indexOf(guess) ? 'higher' : 'lower';
}

/** How many of a value are already in the middle (4 = none left in the deck). */
export const outCount = (g: Game, value: number) => g.piles[value - 2].length;

/** Values the guesser can still sensibly name: not all four out, and on the right side after a miss. */
export function possible(g: Game, value: number) {
  if (outCount(g, value) >= 4) return false;
  if (g.firstGuess == null || g.deck.length === 0) return true;
  const dir = direction(g.firstGuess, g.deck[0].value, rulesOf(g).order);
  return dir === 'higher' ? rankIn(g, value) > rankIn(g, g.firstGuess) : rankIn(g, value) < rankIn(g, g.firstGuess);
}

/** The guesser names a value. A wrong first guess opens the second chance; otherwise the card goes to the middle. */
export function guess(g: Game, value: number): Game {
  if (!VALUES.includes(value) || g.result || g.over || g.handover || g.deck.length === 0) return g;
  const [card, ...deck] = g.deck;
  const hit = card.value === value;
  if (!hit && g.firstGuess == null) return { ...g, firstGuess: value };
  const outcome: Outcome = hit ? (g.firstGuess == null ? 'first' : 'second') : 'miss';
  const r = rulesOf(g);
  // Reverse: a miss puts 1 in the dealer's pot; survival: nothing is saved (a miss costs a life instead).
  const sips = r.mode === 'reverse' ? (outcome === 'miss' ? 1 : 0) : r.mode === 'survival' ? 0 : outcome === 'first' ? r.first : outcome === 'second' ? r.second : 0;
  // The count that moves the deck on: misses in a row (reverse: right guesses in a row).
  const counts = r.mode === 'reverse' ? outcome !== 'miss' : outcome === 'miss';
  return {
    ...g,
    deck,
    piles: g.piles.map((p, i) => (i === card.value - 2 ? [...p, card] : p)),
    result: { card, outcome, sips },
    misses: counts ? g.misses + 1 : 0,
    saved: g.rules ? Math.min(POT_MAX, g.saved + sips) : g.saved + sips,
    ...(g.lives && outcome === 'miss' ? { lives: g.lives.map((n, i) => (i === g.guesser ? Math.max(0, n - 1) : n)) } : {}),
  };
}

/** On to the next player; after three misses in a row the deck moves one seat to the left. */
export function next(g: Game, players: number): Game {
  if (!g.result) return g;
  const base = { ...g, result: null, firstGuess: null };
  const drink = (who: number) => g.drank.map((d, i) => (i === who ? d + g.saved : d));
  const r = rulesOf(g);
  const out = outOf(g);
  const gives = r.mode === 'reverse';
  // Survival: over once one player (or none) is still in.
  const alive = g.lives ? g.lives.filter((n) => n > 0).length : players;
  if (g.deck.length === 0 || alive <= 1) {
    return { ...base, over: true, handover: { dealer: g.dealer, sips: g.saved, ...(gives ? { gives } : {}) }, drank: gives ? g.drank : drink(g.dealer), saved: 0 };
  }
  if (g.misses >= r.misses) {
    let dealer = (g.dealer + 1) % players;
    while (out(dealer)) dealer = (dealer + 1) % players;
    return {
      ...base,
      dealer,
      // The new dealer goes on with whoever sits after the last guesser.
      guesser: nextGuesser(g.guesser, dealer, players, out),
      misses: 0,
      saved: 0,
      // Reverse: the dealer hands the pot out (nobody's tally grows for it).
      handover: { dealer: g.dealer, sips: g.saved, ...(gives ? { gives } : {}) },
      drank: gives ? g.drank : drink(g.dealer),
    };
  }
  return { ...base, guesser: nextGuesser(g.guesser, g.dealer, players, out) };
}

/** Closes the dealer change screen. */
export const takeOver = (g: Game): Game => ({ ...g, handover: null });
