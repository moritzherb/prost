import type { FeatureId } from '../../premium/catalog';
import { allowedDeck, CLASSIC_DECK, cleanDeck, poolOf, type Deck } from '../../premium/deck';
import { PACKS } from './packs';

/*
 * He's a 10/10, but…'s Premium options (master spec 6.17): card packs, cards of your own with
 * categories, category filters, decks as presets, and modes of your own (your wording, your name
 * for it). The classic cards and modes stay free.
 */

export interface CustomMode {
  id: string;
  /** The button's name, e.g. "They". */
  name: string;
  /** What the card says first, e.g. "They’re a 10, but …". */
  lead: string;
}

export interface TenSetup {
  deck: Deck;
  modes: CustomMode[];
  id?: string;
}

export const MAX_MODES = 6;
export const CLASSIC_TEN: TenSetup = { deck: CLASSIC_DECK, modes: [] };
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function cleanTen(raw: unknown): TenSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof TenSetup, unknown>>;
  const modes = (Array.isArray(r.modes) ? r.modes : [])
    .map((m): CustomMode | null => {
      const x = m as Partial<Record<keyof CustomMode, unknown>>;
      const id = typeof x?.id === 'string' ? x.id.replace(/[^a-z0-9-]/gi, '').slice(0, 24) : '';
      const name = str(x?.name, 20);
      const lead = str(x?.lead, 60);
      return id && name && lead ? { id, name, lead } : null;
    })
    .filter((m): m is CustomMode => !!m)
    .filter((m, i, all) => all.findIndex((y) => y.id === m.id) === i)
    .slice(0, MAX_MODES);
  return { deck: cleanDeck(r.deck, PACKS), modes, ...(typeof r.id === 'string' ? { id: r.id } : {}) };
}

/** What may be played (checked at every start): each part with its feature. */
export function allowedTen(s: TenSetup, unlocked: (id: FeatureId) => boolean): TenSetup {
  return {
    deck: allowedDeck(s.deck, { packs: unlocked('ten-but.packs'), cards: unlocked('ten-but.cards'), filters: unlocked('ten-but.filters') }),
    modes: unlocked('ten-but.modes') ? s.modes : [],
  };
}

/** The cards to deal. */
export const cardsOf = (s: TenSetup) => poolOf(s.deck, PACKS, true);
