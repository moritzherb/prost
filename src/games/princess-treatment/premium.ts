import type { FeatureId } from '../../premium/catalog';
import { allowedDeck, CLASSIC_DECK, cleanDeck, poolOf, type Deck } from '../../premium/deck';
import { PACKS } from './packs';

/*
 * Princess/King Treatment's Premium options (master spec 6.16): card packs, pack filters and decks
 * as presets. The classic cards and the Bare Minimum / Treatment verdicts stay free. Verdicts of
 * your own were removed: a saved pair (`verdicts`) is kept in storage untouched, never played.
 */

export interface PrincessSetup {
  deck: Deck;
  /** Verdicts of your own from before that feature was removed, kept as saved. */
  verdicts?: unknown;
  id?: string;
}

export const CLASSIC_PRINCESS: PrincessSetup = { deck: CLASSIC_DECK };

export function cleanPrincess(raw: unknown): PrincessSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof PrincessSetup, unknown>>;
  return {
    deck: cleanDeck(r.deck, PACKS),
    ...(r.verdicts && typeof r.verdicts === 'object' ? { verdicts: r.verdicts } : {}),
    ...(typeof r.id === 'string' ? { id: r.id } : {}),
  };
}

/** What may be played (checked at every start): each part with its feature. */
export function allowedPrincess(s: PrincessSetup, unlocked: (id: FeatureId) => boolean): PrincessSetup {
  return { deck: allowedDeck(s.deck, { packs: unlocked('princess-treatment.packs'), filters: unlocked('princess-treatment.filters') }) };
}

export const cardsOf = (s: PrincessSetup) => poolOf(s.deck, PACKS, true);
