import type { FeatureId } from '../../premium/catalog';
import { allowedDeck, CLASSIC, CLASSIC_DECK, cleanDeck, poolOf, type Deck } from '../../premium/deck';
import { FATES } from './fates';
import { PACKS } from './packs';

/*
 * Who Drinks?'s Premium options (master spec 6.15): fate packs, fates of your own with categories,
 * category filters, decks as presets, and scoring without alcohol (points, or harmless tasks only).
 * The classic wheel and its fates stay exactly as they are, and free.
 */

export interface WhoSetup {
  deck: Deck;
  /** Sips (the classic fates), points for doing a task, or harmless tasks only. */
  scoring: 'sips' | 'points' | 'harmless';
}
export const CLASSIC_WHO: WhoSetup = { deck: CLASSIC_DECK, scoring: 'sips' };

export type Slice = { kind: 'fate'; make: (typeof FATES)[number] } | { kind: 'card'; text: string; custom: boolean };

export function cleanWho(raw: unknown): WhoSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof WhoSetup, unknown>>;
  return { deck: cleanDeck(r.deck, PACKS), scoring: r.scoring === 'points' || r.scoring === 'harmless' ? r.scoring : 'sips' };
}

/** What may be played: the deck with its features (checked again in poolOf), scoring with its own. */
export function allowedWho(w: WhoSetup, unlocked: (id: FeatureId) => boolean): WhoSetup {
  const deck = allowedDeck(w.deck, { packs: unlocked('who-drinks.packs'), cards: unlocked('who-drinks.cards'), filters: unlocked('who-drinks.filters') });
  return { deck, scoring: unlocked('who-drinks.scoring') ? w.scoring : 'sips' };
}

/**
 * What the wheel can hand out. The classic fates (they're about drinking) only with sips scoring;
 * with points or harmless tasks only cards, and with none picked, every Premium pack.
 */
export function wheelPool(w: WhoSetup, premium: boolean): Slice[] {
  const fates: Slice[] = FATES.map((make) => ({ kind: 'fate', make }));
  if (!premium) return fates;
  const sips = w.scoring === 'sips';
  const classicOn = w.deck.packs.includes(CLASSIC) && !w.deck.off.includes(CLASSIC);
  const cards: Slice[] = poolOf(w.deck, PACKS, true).map((c) => ({ kind: 'card', ...c }));
  if (sips) return [...(classicOn ? fates : []), ...cards].length ? [...(classicOn ? fates : []), ...cards] : fates;
  if (cards.length) return cards;
  // Nothing alcohol-free picked: the Premium packs not turned off (all of them if every one is).
  const open = PACKS.filter((p) => !p.free && !w.deck.off.includes(p.id));
  return (open.length ? open : PACKS.filter((p) => !p.free)).flatMap((p) => p.cards.map((text) => ({ kind: 'card' as const, text, custom: false })));
}
