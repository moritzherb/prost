import { tx } from '../i18n';
import { grants, type Entitlement } from './entitlements';
import { openPaywall } from './paywallStore';
import { getEntitlements, useEntitlements } from './store';

/*
 * Every Premium feature in the app, in one place: what it needs and what the paywall says about it.
 * A feature joins this list in the phase that builds it (docs/PREMIUM_FEATURE_MATRIX.md).
 */
export interface Feature {
  /** A game id, or a Hub area. */
  area: string;
  /** English; render with t(). */
  name: string;
  /** English; render with t(). */
  description: string;
  requires: Entitlement;
  /** Free users may look at it (a design on a preview table) without using it. */
  preview: boolean;
  /** Works without a connection. */
  offline: boolean;
  /** Needs the backend (sharing, friends). */
  cloud: boolean;
}

const local = (area: string, name: string, description: string): Feature => ({ area, name, description, requires: 'premium', preview: false, offline: true, cloud: false });

export const FEATURES = {
  'number-flip.tournament': local('number-flip', tx('Tournament'), tx('Scores add up over the rounds. Lowest total wins.')),
  'number-flip.survival': local('number-flip', tx('Survival'), tx('3 lives each. The highest score of a round loses one. Last one standing wins.')),
  'number-flip.daily': local('number-flip', tx('Daily challenge'), tx('Today’s dice, the same for everyone who plays today. One box each: beat the others, and your best.')),
  'bus-driver.roads': local('bus-driver', tx('Diamond and Zigzag roads'), tx('Drive the bus over a diamond or a zigzag of cards instead of the classic road.')),
  'bus-driver.length': local('bus-driver', tx('Ride length'), tx('A short or a long ride, on any road. A miss never costs more than on the classic ride.')),
  'bus-driver.custom-ride': local('bus-driver', tx('Custom rides'), tx('Build your own ride: road, length, which questions in which order, and what a miss does. Save it, and share it with friends.')),
  'party.boards': local('party', tx('Your own boards'), tx('Make boards of your own in the editor, change and save them, and play them. Boards you saved before stay free to play.')),
  'party.board-packs': local('party', tx('Board packs'), tx('More boards to play: the Beach bar and the Ski hut, each with its own world.')),
  'party.pawns': local('party', tx('Pawn collection'), tx('Gold, Disco and all the figures, from the Unicorn to the Alien, as pawns.')),
  'party.settings': local('party', tx('Game settings'), tx('A short game, two dice or a small die, winning by reaching the finish, a 6 rolls again.')),
  'party.share': { ...local('party', tx('Share boards'), tx('Share your boards with a code, and play the boards your friends share.')), cloud: true, offline: false },
  'number-flip.challenges': local('number-flip', tx('Challenges'), tx('Make your own row of dice, save it, and share it: everyone plays the same rolls.')),
  'number-flip.advanced': local('number-flip', tx('Advanced match settings'), tx('Boxes from 1–6 to 1–12, any number of tournament rounds, how a tournament is won, and the time limit of Time attack.')),
  'number-flip.teams': local('number-flip', tx('2 v 2 teams'), tx('Four players in two teams: both boxes of a team add up, the lower team total wins.')),
  'number-flip.time-attack': local('number-flip', tx('Time attack'), tx('45 seconds for your whole box. Whatever is still open when time runs out counts.')),
  'cosmetics.box': {
    area: 'collection',
    name: tx('Premium box designs'),
    description: tx('Ebony, Cherry and Oak boxes for Number Flip. Only the look changes, never the game.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
  'cosmetics.dice': {
    area: 'collection',
    name: tx('Premium dice'),
    description: tx('Ruby, Jade and Midnight dice for the dice games, every number as easy to read as ever.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
  'cosmetics.party-world': {
    area: 'collection',
    name: tx('Party worlds'),
    description: tx('Neon night, Sunset and Forest worlds for every Party board. Only the look changes, never the game.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
  'cosmetics.card-backs': {
    area: 'collection',
    name: tx('Premium card backs'),
    description: tx('Neon, Velvet, Gold and Night sky backs for every card game. Only the look changes, never the game.'),
    requires: 'premium',
    preview: true,
    offline: true,
    cloud: false,
  },
} satisfies Record<string, Feature>;

export type FeatureId = keyof typeof FEATURES;

export const unlocked = (id: FeatureId, owned = getEntitlements()) => grants(owned, FEATURES[id].requires);

/** `fn` when the feature is unlocked; else a function that opens the paywall for it. */
export function gated<A extends unknown[]>(id: FeatureId, fn: (...a: A) => void, owned = getEntitlements()): (...a: A) => void {
  return unlocked(id, owned) ? fn : () => openPaywall(id);
}

/** The feature's state for a screen, kept current when a purchase lands. */
export function useFeature(id: FeatureId) {
  const owned = useEntitlements();
  return { unlocked: unlocked(id, owned), gate: <A extends unknown[]>(fn: (...a: A) => void) => gated(id, fn, owned) };
}
