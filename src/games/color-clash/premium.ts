import type { FeatureId } from '../../premium/catalog';
import { CLASSIC_CLASH, CLASSIC_DECK, COLORS, type Color, type ClashRules, type DeckSpec } from './logic';

/*
 * Color Clash's Premium options (master spec 6.20): Chaos and Reverse, a deck of your own (only
 * the existing card types, colours and how many), the optional "Dazwischen werfen" rule, a
 * tournament, and presets. No generic rules editor: it was rejected.
 */

export { CLASSIC_CLASH, CLASSIC_DECK, type ClashRules, type DeckSpec };
export const DECK_LIMITS = { zero: 2, numbers: 3, action: 4, universal: 8 };

const count = (v: unknown, max: number, d: number) => (typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(0, v)) : d);

/** A deck spec as it may be played, or null (fewer than 2 colours, or no numbers). */
export function cleanDeckSpec(raw: unknown): DeckSpec | null {
  const r = raw as Partial<Record<keyof DeckSpec, unknown>> | null;
  if (!r || typeof r !== 'object') return null;
  const colors = COLORS.filter((c) => Array.isArray(r.colors) && (r.colors as unknown[]).includes(c)) as Color[];
  const spec: DeckSpec = {
    colors,
    zero: count(r.zero, DECK_LIMITS.zero, CLASSIC_DECK.zero),
    numbers: count(r.numbers, DECK_LIMITS.numbers, CLASSIC_DECK.numbers),
    block: count(r.block, DECK_LIMITS.action, CLASSIC_DECK.block),
    turnaround: count(r.turnaround, DECK_LIMITS.action, CLASSIC_DECK.turnaround),
    burden: count(r.burden, DECK_LIMITS.action, CLASSIC_DECK.burden),
    spectrum: count(r.spectrum, DECK_LIMITS.universal, CLASSIC_DECK.spectrum),
    overload: count(r.overload, DECK_LIMITS.universal, CLASSIC_DECK.overload),
  };
  return colors.length >= 2 && spec.numbers >= 1 ? spec : null;
}

export function cleanClash(raw: unknown): ClashRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ClashRules, unknown>>;
  return {
    mode: r.mode === 'chaos' || r.mode === 'reverse' ? r.mode : 'classic',
    jumpIn: r.jumpIn === true,
    deck: r.deck == null ? null : cleanDeckSpec(r.deck),
  };
}

export function allowedClash(raw: unknown, unlocked: (id: FeatureId) => boolean): ClashRules {
  const r = cleanClash(raw);
  return {
    mode: r.mode !== 'classic' && unlocked('color-clash.modes') ? r.mode : 'classic',
    jumpIn: r.jumpIn && unlocked('color-clash.jump-in'),
    deck: unlocked('color-clash.deck') ? r.deck : null,
  };
}

export const isClassic = (r: ClashRules) => JSON.stringify(r) === JSON.stringify(CLASSIC_CLASH);
