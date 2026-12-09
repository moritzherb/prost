import type { FeatureId } from '../../premium/catalog';
import { allowedDeck, CLASSIC_DECK, cleanDeck, poolOf, type Deck } from '../../premium/deck';
import { PACKS } from './packs';

/*
 * He's a 10/10, but…'s Premium options (master spec 6.17): card packs, pack filters and decks as
 * presets. The classic cards and the He / She / Mixed modes stay free. Modes of your own were
 * removed: a saved list (`modes`) is kept in storage untouched, never played.
 */

export interface TenSetup {
  deck: Deck;
  /** Modes of your own from before that feature was removed, kept as saved. */
  modes?: unknown[];
  id?: string;
}

export const CLASSIC_TEN: TenSetup = { deck: CLASSIC_DECK };

export function cleanTen(raw: unknown): TenSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof TenSetup, unknown>>;
  return {
    deck: cleanDeck(r.deck, PACKS),
    ...(Array.isArray(r.modes) && r.modes.length ? { modes: r.modes } : {}),
    ...(typeof r.id === 'string' ? { id: r.id } : {}),
  };
}

/** What may be played (checked at every start): each part with its feature. */
export function allowedTen(s: TenSetup, unlocked: (id: FeatureId) => boolean): TenSetup {
  return { deck: allowedDeck(s.deck, { packs: unlocked('ten-but.packs'), filters: unlocked('ten-but.filters') }) };
}

/** The cards to deal. */
export const cardsOf = (s: TenSetup) => poolOf(s.deck, PACKS, true);
