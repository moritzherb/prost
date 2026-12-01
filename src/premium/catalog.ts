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
