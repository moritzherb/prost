import type { FeatureId } from '../../premium/catalog';
import type { GlyphName } from '../../lib/glyphs';
import { allowedDeck, CLASSIC_DECK, cleanDeck, poolOf, type Deck } from '../../premium/deck';
import { PACKS } from './packs';

/*
 * Princess/King Treatment's Premium options (master spec 6.16): card packs, cards of your own with
 * categories, category filters, decks as presets, and a pair of verdicts of your own (label,
 * colour, icon). The classic cards and the Bare Minimum / Treatment verdicts stay free.
 */

export interface VerdictLook {
  label: string;
  /** #rrggbb */
  color: string;
  icon: GlyphName;
}
export interface Verdicts {
  left: VerdictLook;
  right: VerdictLook;
}

export interface PrincessSetup {
  deck: Deck;
  /** null: the classic Bare Minimum / Treatment heads. */
  verdicts: Verdicts | null;
  id?: string;
}

export const CLASSIC_PRINCESS: PrincessSetup = { deck: CLASSIC_DECK, verdicts: null };
/** Icons a verdict may have (all from lib/glyphs.ts). */
export const VERDICT_ICONS: GlyphName[] = ['wrong', 'check', 'heart', 'crown', 'star', 'down', 'trophy', 'target'];

function cleanLook(raw: unknown): VerdictLook | null {
  const r = raw as Partial<Record<keyof VerdictLook, unknown>> | null;
  const label = typeof r?.label === 'string' ? r.label.trim().slice(0, 20) : '';
  const color = typeof r?.color === 'string' && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '';
  const icon = VERDICT_ICONS.includes(r?.icon as GlyphName) ? (r!.icon as GlyphName) : null;
  return label && color && icon ? { label, color, icon } : null;
}

export function cleanPrincess(raw: unknown): PrincessSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof PrincessSetup, unknown>>;
  const v = r.verdicts as Partial<Verdicts> | null;
  const left = cleanLook(v?.left);
  const right = cleanLook(v?.right);
  return { deck: cleanDeck(r.deck, PACKS), verdicts: left && right ? { left, right } : null, ...(typeof r.id === 'string' ? { id: r.id } : {}) };
}

/** What may be played (checked at every start): each part with its feature. */
export function allowedPrincess(s: PrincessSetup, unlocked: (id: FeatureId) => boolean): PrincessSetup {
  return {
    deck: allowedDeck(s.deck, { packs: unlocked('princess-treatment.packs'), cards: unlocked('princess-treatment.cards'), filters: unlocked('princess-treatment.filters') }),
    verdicts: unlocked('princess-treatment.verdicts') ? s.verdicts : null,
  };
}

export const cardsOf = (s: PrincessSetup) => poolOf(s.deck, PACKS, true);
