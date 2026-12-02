/*
 * Card decks for the talking games (Who Drinks?, Princess/King Treatment, He's a 10/10 but…):
 * packs of built-in cards (the classic one free, the others Premium), cards of your own with a
 * category, and categories to turn off. A deck is what a preset saves and shares. Built-in cards
 * are English keys (translated when shown); cards of your own are shown as typed (store-safe).
 */

export const CLASSIC = 'classic';
export const LIMITS = { custom: 200, text: 160, cat: 24 };

export interface Pack {
  id: string;
  /** English; render with t(). */
  name: string;
  /** English keys; render with t(). */
  cards: readonly string[];
  /** The classic pack: free for everyone. */
  free?: boolean;
  /** How many cards it stands for, when they aren't listed here (Who Drinks?'s classic fates). */
  count?: number;
}

export interface CustomCard {
  id: string;
  text: string;
  /** Its category (typed by the group; '' for none). */
  cat: string;
}

export interface Deck {
  /** Packs in play (by id). */
  packs: string[];
  custom: CustomCard[];
  /** Categories turned off: pack ids, or `cat:` and a category of your own ('cat:' alone: none). */
  off: string[];
}

export const CLASSIC_DECK: Deck = { packs: [CLASSIC], custom: [], off: [] };

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A deck as it may be played (known packs in pack order; sound cards of your own, capped). */
export function cleanDeck(raw: unknown, packs: readonly Pack[]): Deck {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Deck, unknown>>;
  const picked = Array.isArray(r.packs) ? r.packs : [CLASSIC];
  const ids = packs.filter((p) => picked.includes(p.id)).map((p) => p.id);
  const custom = (Array.isArray(r.custom) ? r.custom : [])
    .map((c): CustomCard | null => {
      const x = c as Partial<Record<keyof CustomCard, unknown>>;
      const id = typeof x?.id === 'string' ? x.id.replace(/[^a-z0-9-]/gi, '').slice(0, 24) : '';
      const text = str(x?.text, LIMITS.text);
      return id && text ? { id, text, cat: str(x?.cat, LIMITS.cat) } : null;
    })
    .filter((c): c is CustomCard => !!c)
    .filter((c, i, all) => all.findIndex((y) => y.id === c.id) === i)
    .slice(0, LIMITS.custom);
  const off = (Array.isArray(r.off) ? r.off : []).filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, LIMITS.cat + 4)).slice(0, 64);
  return { packs: ids.length ? ids : [CLASSIC], custom, off };
}

export interface PoolCard {
  text: string;
  /** Typed by the group: shown as typed (store-safe), not translated. */
  custom: boolean;
}

/**
 * The cards to play: the packs in play and cards of your own, minus categories turned off. Without
 * Premium only the free pack. Nothing left: the free pack.
 */
export function poolOf(deck: Deck, packs: readonly Pack[], premium: boolean): PoolCard[] {
  const free = packs.filter((p) => p.free).flatMap((p) => p.cards.map((text) => ({ text, custom: false })));
  if (!premium) return free;
  const built = packs.filter((p) => deck.packs.includes(p.id) && !deck.off.includes(p.id)).flatMap((p) => p.cards.map((text) => ({ text, custom: false })));
  const own = deck.custom.filter((c) => !deck.off.includes(catKey(c.cat))).map((c) => ({ text: c.text, custom: true }));
  const pool = [...built, ...own];
  return pool.length ? pool : free;
}

/** What of a deck may be played: packs, cards of your own and filters each only with their feature. */
export function allowedDeck(deck: Deck, may: { packs: boolean; cards: boolean; filters: boolean }): Deck {
  return { packs: may.packs ? deck.packs : [CLASSIC], custom: may.cards ? deck.custom : [], off: may.filters ? deck.off : [] };
}

/** A category of your own as the filter keeps it (apart from the packs' ids). */
export const catKey = (cat: string) => `cat:${cat}`;

/** The categories of your own cards (for the filter; '' for cards without one). */
export const customCats = (deck: Deck) => [...new Set(deck.custom.map((c) => c.cat))];

/** Only the free pack in play, your own cards kept but filtered out. */
export const classicOnly = (deck: Deck): Deck => ({ packs: [CLASSIC], custom: deck.custom, off: customCats(deck).map(catKey) });
