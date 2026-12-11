import type { FeatureId } from '../../premium/catalog';
import type { GlyphName } from '../../lib/glyphs';
import { CARDS, DECK, GLASS_ID, type TaskCard } from './cards';

/*
 * Klatschen's custom decks (master spec 6.4): turn cards on and off, choose how many of each, and
 * add cards of your own (title, text, icon). The original 60-card deck stays free. The glass stays
 * at 1 to 4 (never more to clap at the end) and a deck at 8 to 60 cards. Custom standing rules
 * are not part of it: the game's premise stays as it is.
 */

/** Icons a card of your own may have (all from lib/glyphs.ts). */
export const ICONS: GlyphName[] = ['star', 'music', 'cheers', 'question', 'heart', 'target', 'dice', 'crown', 'eye', 'speech', 'group', 'cake'];
const COLORS = ['var(--c-yellow)', 'var(--c-pink)', 'var(--c-blue)', 'var(--c-mint)', 'var(--c-lilac)', 'var(--c-orange)', 'var(--c-teal)', 'var(--c-red)'];
export const LIMITS = { min: 8, max: 60, perCard: 8, custom: 20 };

export interface CustomCard {
  id: string;
  title: string;
  text: string;
  icon: GlyphName;
  count: number;
}

export interface DeckConfig {
  /** How many of each original card (by its id); missing: as in the original deck. */
  counts: Record<string, number>;
  custom: CustomCard[];
}

const clamp = (n: unknown, min: number, max: number, d: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A deck as it may be played, or null (too few or too many cards). */
export function cleanDeckConfig(raw: unknown): DeckConfig | null {
  const r = raw as Partial<DeckConfig> | null;
  if (!r || typeof r !== 'object') return null;
  const given = r.counts && typeof r.counts === 'object' ? r.counts : {};
  const counts = Object.fromEntries(CARDS.map((c) => [c.id, c.id === GLASS_ID ? clamp(given[c.id], 1, 4, c.count) : clamp(given[c.id], 0, LIMITS.perCard, c.count)]));
  const custom = (Array.isArray(r.custom) ? r.custom : [])
    .map((c): CustomCard | null => {
      const title = text(c?.title, 30);
      const body = text(c?.text, 160);
      const id = typeof c?.id === 'string' ? c.id.replace(/[^a-z0-9-]/gi, '').slice(0, 24) : '';
      if (!title || !body || !id || !ICONS.includes(c.icon)) return null;
      return { id, title, text: body, icon: c.icon, count: clamp(c.count, 0, LIMITS.perCard, 1) };
    })
    .filter((c): c is CustomCard => !!c)
    // One card per id (a shared code could carry two).
    .filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i)
    .slice(0, LIMITS.custom);
  const total = Object.values(counts).reduce((s, n) => s + n, 0) + custom.reduce((s, c) => s + c.count, 0);
  if (total < LIMITS.min || total > LIMITS.max) return null;
  return { counts, custom };
}

/** Every card the deck can hold: the originals and your own (shown with your text as typed). */
export const cardsFor = (cfg: DeckConfig | null): (TaskCard & { custom?: boolean })[] => [
  ...CARDS,
  ...(cfg?.custom ?? []).map((c, i) => ({ id: `custom-${c.id}`, icon: c.icon, title: c.title, text: c.text, color: COLORS[i % COLORS.length], count: c.count, custom: true })),
];

/** The deck, one entry per card: the original 60, or a custom deck. */
export function deckOf(cfg: DeckConfig | null): string[] {
  if (!cfg) return DECK;
  return [...CARDS.flatMap((c) => Array<string>(cfg.counts[c.id] ?? c.count).fill(c.id)), ...cfg.custom.flatMap((c) => Array<string>(c.count).fill(`custom-${c.id}`))];
}

/** What may be played: a custom deck only with Premium. */
export const allowedDeck = (raw: unknown, unlocked: (id: FeatureId) => boolean) => (unlocked('klatschen.deck') ? cleanDeckConfig(raw) : null);
