import { newDeck, type Card } from '../../lib/cards';
import { shuffle } from '../../lib/random';

/*
 * Beat the Deck: nine cards face up in a grid, the rest face down as the draw pile. Pick a grid
 * card and say whether the next card from the pile is higher or lower. Right: it goes on top of
 * the grid card. Wrong, or the same rank: that place is turned over, out of the game. Through the
 * whole pile with at least one place left: you win. All nine turned over: you lose.
 */

export const PLACES = 9;

/** How a game is played (Premium may change it, premium.ts). */
export interface BtdRules {
  places: number;
  /** Easy: the same rank counts as right. Hard: never the same place twice in a row. */
  level: 'easy' | 'normal' | 'hard';
  /** Survival: 3 lives before a wrong guess costs a place. Perfect: one wrong guess ends it. Time: the screen's clock. */
  mode: 'classic' | 'survival' | 'time' | 'perfect';
}
export const CLASSIC_BTD: BtdRules = { places: PLACES, level: 'normal', mode: 'classic' };
export const SURVIVAL_LIVES = 3;

export interface Place {
  /** The card on top. */
  top: Card;
  /** Cards in this place (for the stack's height). */
  count: number;
  /** The cards under the top one, the first laid first (they peek out of the pile). */
  below: Card[];
  dead: boolean;
}

export interface Game {
  places: Place[];
  deck: Card[];
  /** The last guess: which place, and whether it was right (for the animation and the line on top). */
  last: { place: number; card: Card; right: boolean } | null;
  /** The rules played (absent: the classic ones). */
  rules?: BtdRules;
  /** Survival: lives left. */
  lives?: number;
  /** Perfect run: a guess was wrong. */
  failed?: boolean;
}

export function newGame(deck: Card[] = shuffle(newDeck()), rules?: BtdRules): Game {
  const rest = [...deck];
  const places = Array.from({ length: rules?.places ?? PLACES }, () => ({ top: rest.pop()!, count: 1, below: [], dead: false }));
  const g: Game = { places, deck: rest, last: null };
  return rules ? { ...g, rules, ...(rules.mode === 'survival' ? { lives: SURVIVAL_LIVES } : {}) } : g;
}

export type Guess = 'higher' | 'lower';

/** Hard: never the same place twice in a row (unless it's the only one left). */
export const resting = (g: Game, place: number) => g.rules?.level === 'hard' && g.last?.place === place && alive(g) > 1;

export function guess(g: Game, place: number, how: Guess): Game {
  const p = g.places[place];
  if (!p || p.dead || !g.deck.length || over(g)) return g;
  const r = g.rules;
  if (resting(g, place)) return g;
  const deck = g.deck.slice(0, -1);
  const card = g.deck[g.deck.length - 1];
  const same = card.value === p.top.value;
  const right = same ? r?.level === 'easy' : how === 'higher' ? card.value > p.top.value : card.value < p.top.value;
  // Survival: a life goes first.
  const spare = !right && (g.lives ?? 0) > 0;
  const places = g.places.map((x, i) => (i === place ? { top: card, count: x.count + 1, below: [...x.below, x.top], dead: !right && !spare } : x));
  return {
    ...g,
    places,
    deck,
    last: { place, card, right },
    ...(spare ? { lives: g.lives! - 1 } : {}),
    ...(!right && r?.mode === 'perfect' ? { failed: true } : {}),
  };
}

export const alive = (g: Game) => g.places.filter((p) => !p.dead).length;
export const won = (g: Game) => !g.failed && !g.deck.length && alive(g) > 0;
export const lost = (g: Game) => !!g.failed || alive(g) === 0;
export const over = (g: Game) => won(g) || lost(g);
