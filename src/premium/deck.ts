/*
 * Card decks for the talking games (Who Drinks?, Princess/King Treatment, He's a 10/10 but…):
 * packs of built-in cards (the classic one free, the others Premium) and packs to turn off. A deck
 * is what a preset saves and shares. Built-in cards are English keys (translated when shown).
 * `custom` holds cards of your own from before that feature was removed: still cleaned and saved,
 * never dealt, so nobody's data is lost.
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
}

/**
 * The cards to play: the packs in play, minus the ones turned off. Without Premium only the free
 * pack. Nothing left: the free pack. Cards of your own (a removed feature) stay saved but are not
 * dealt.
 */
export function poolOf(deck: Deck, packs: readonly Pack[], premium: boolean): PoolCard[] {
  const free = packs.filter((p) => p.free).flatMap((p) => p.cards.map((text) => ({ text })));
  if (!premium) return free;
  // A card in two packs is dealt once.
  const pool = [...new Set(packs.filter((p) => deck.packs.includes(p.id) && !deck.off.includes(p.id)).flatMap((p) => p.cards))].map((text) => ({ text }));
  return pool.length ? pool : free;
}

/** What of a deck may be played: packs and filters each only with their feature (saved cards of your own kept as they are). */
export function allowedDeck(deck: Deck, may: { packs: boolean; filters: boolean }): Deck {
  return { packs: may.packs ? deck.packs : [CLASSIC], custom: deck.custom, off: may.filters ? deck.off : [] };
}

/** Only the free pack in play (saved cards of your own kept). */
export const classicOnly = (deck: Deck): Deck => ({ packs: [CLASSIC], custom: deck.custom, off: [] });
