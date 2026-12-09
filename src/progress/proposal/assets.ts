import type { Rarity } from './economy';

/*
 * PROPOSAL ONLY: the season assets model A's reward tracks need (docs/SEASON_ECONOMY_PROPOSAL.md,
 * part 6). Placeholders, not artwork: nothing here exists yet, and every one needs design and the
 * owner's approval. Each uses a Collection category the app already renders (premium/cosmetics.ts),
 * so no new kind of cosmetic is needed. proposal.test.ts checks this list matches model A's tracks.
 */

export interface SeasonAsset {
  track: 'free' | 'premium';
  level: number;
  rarity: Rarity;
  /** Placeholder name; the season's theme gives the real one. */
  name: string;
  /** Existing Collection category (premium/cosmetics.ts). */
  category: string;
  /** What it is for, visually. */
  purpose: string;
}

export const SEASON_ASSETS: SeasonAsset[] = [
  // Free track: every 4th level.
  { track: 'free', level: 4, rarity: 'common', name: 'Season dice colour', category: 'dice', purpose: 'First reward within the first game night: a recolour of the dice in the season palette.' },
  { track: 'free', level: 8, rarity: 'common', name: 'Season Tic-Tac-Toe marks', category: 'ttt', purpose: 'Small, often-seen marks in the season palette.' },
  { track: 'free', level: 12, rarity: 'common', name: 'Season wheel', category: 'wheel', purpose: 'Spin wheel colours in the season palette.' },
  { track: 'free', level: 16, rarity: 'rare', name: 'Season card back', category: 'card-back', purpose: 'First Rare: the season motif on every card game, seen by the whole table.' },
  { track: 'free', level: 20, rarity: 'common', name: 'Season talk card', category: 'talk-card', purpose: 'Party card games in the season palette.' },
  { track: 'free', level: 24, rarity: 'rare', name: 'Season table', category: 'table', purpose: 'Second Rare, reached by occasional players too: the table surface behind every game.' },
  { track: 'free', level: 28, rarity: 'common', name: 'Season race track', category: 'race-track', purpose: 'Horse Race ground in the season theme.' },
  { track: 'free', level: 32, rarity: 'common', name: 'Season quiz look', category: 'quiz', purpose: 'Pub Quiz cards in the season palette.' },
  { track: 'free', level: 36, rarity: 'common', name: 'Season dice box', category: 'box', purpose: 'Dice box wood or finish in the season theme.' },
  { track: 'free', level: 40, rarity: 'legendary', name: 'Season emblem card back (free)', category: 'card-back', purpose: 'The free track\'s goal: the season\'s signature card back, only for finishing the season.' },
  // Premium track: even levels plus 5, 15, 25, 35.
  { track: 'premium', level: 2, rarity: 'common', name: 'Season dice colour (premium)', category: 'dice', purpose: 'An instant first Premium reward in the second colourway.' },
  { track: 'premium', level: 4, rarity: 'common', name: 'Season TTT marks (premium)', category: 'ttt', purpose: 'Second colourway of the marks.' },
  { track: 'premium', level: 5, rarity: 'rare', name: 'Season reveal', category: 'reveal', purpose: 'An animated card reveal: motion the free track doesn\'t have.' },
  { track: 'premium', level: 6, rarity: 'common', name: 'Season wheel (premium)', category: 'wheel', purpose: 'Second colourway of the wheel.' },
  { track: 'premium', level: 8, rarity: 'rare', name: 'Season throw figure', category: 'throw', purpose: 'A new Schweinerei throw figure in the season theme.' },
  { track: 'premium', level: 10, rarity: 'legendary', name: 'Season party world', category: 'party-world', purpose: 'First Legendary: the Party board\'s whole world in the season theme.' },
  { track: 'premium', level: 12, rarity: 'common', name: 'Season talk card (premium)', category: 'talk-card', purpose: 'Second colourway of the talk cards.' },
  { track: 'premium', level: 14, rarity: 'common', name: 'Season race figure', category: 'race-figure', purpose: 'A Horse Race figure set in the season theme.' },
  { track: 'premium', level: 15, rarity: 'rare', name: 'Season race show', category: 'race-show', purpose: 'Horse Race result show with a season animation.' },
  { track: 'premium', level: 16, rarity: 'rare', name: 'Season card back (premium)', category: 'card-back', purpose: 'Premium variant of the level-16 card back (foil or animated edge).' },
  { track: 'premium', level: 18, rarity: 'common', name: 'Season quiz look (premium)', category: 'quiz', purpose: 'Second colourway of the quiz cards.' },
  { track: 'premium', level: 20, rarity: 'legendary', name: 'Season fantasy deck', category: 'fantasy', purpose: 'Spellbound card art in the season theme: a full illustrated set.' },
  { track: 'premium', level: 22, rarity: 'common', name: 'Season race track (premium)', category: 'race-track', purpose: 'Second variant of the race ground.' },
  { track: 'premium', level: 24, rarity: 'common', name: 'Season dice box (premium)', category: 'box', purpose: 'Second finish for the dice box.' },
  { track: 'premium', level: 25, rarity: 'rare', name: 'Season wheel sound', category: 'wheel', purpose: 'Wheel with its own sound and slow-down.' },
  { track: 'premium', level: 26, rarity: 'common', name: 'Season table (premium colour)', category: 'table', purpose: 'A second table colour.' },
  { track: 'premium', level: 28, rarity: 'rare', name: 'Season table (premium)', category: 'table', purpose: 'Premium variant of the level-28 table (texture or light).' },
  { track: 'premium', level: 30, rarity: 'legendary', name: 'Season dice set', category: 'dice', purpose: 'Dice with a special material and roll effect.' },
  { track: 'premium', level: 32, rarity: 'rare', name: 'Season throw figure II', category: 'throw', purpose: 'A second throw figure.' },
  { track: 'premium', level: 34, rarity: 'common', name: 'Season TTT board', category: 'ttt', purpose: 'Board style for Mega Tic-Tac-Toe.' },
  { track: 'premium', level: 35, rarity: 'legendary', name: 'Season reveal II', category: 'reveal', purpose: 'The season\'s signature reveal animation.' },
  { track: 'premium', level: 36, rarity: 'rare', name: 'Season race figures II', category: 'race-figure', purpose: 'A second figure set.' },
  { track: 'premium', level: 38, rarity: 'common', name: 'Season talk card III', category: 'talk-card', purpose: 'Third colourway, for the last stretch.' },
  { track: 'premium', level: 40, rarity: 'legendary', name: 'Season emblem set (premium)', category: 'card-back', purpose: 'The Premium goal: the emblem card back in its animated, premium-only version.' },
];
