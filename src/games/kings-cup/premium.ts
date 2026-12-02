import type { FeatureId } from '../../premium/catalog';
import { type Card, type Suit } from '../../lib/cards';
import { CARD_RULES, KING, type CardRule } from './rules';

/*
 * Kings Cup's Premium options (master spec 6.3): your own rule for each of the 13 values, and your
 * own deck (which values, how many of each). The 8, Jack, Queen and King keep what they do in the
 * game (mate, rule, question master, the cup); a custom rule changes what the card says. A deck
 * never has more than 52 cards or more than 4 Kings: a game is never longer, the cup never fuller.
 */

export const VALUES = [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
export const CLASSIC_COUNTS: Record<number, number> = Object.fromEntries(VALUES.map((v) => [v, 4]));
export const DECK_LIMITS = { min: 8, max: 52, perValue: 8, kings: { min: 1, max: 4 } };

export type CustomRules = Record<number, { title: string; text: string }>;

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Rules as they may be played: only real values, a title and a text each, kept short. */
export function cleanRules(raw: unknown): CustomRules {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: CustomRules = {};
  for (const [k, r] of Object.entries(raw as Record<string, unknown>)) {
    const v = Number(k);
    const title = text((r as { title?: unknown })?.title, 30);
    const body = text((r as { text?: unknown })?.text, 200);
    if (VALUES.includes(v) && title && body) out[v] = { title, text: body };
  }
  return out;
}

/** A card's rule: the custom one (marked, its text shown as typed) or the classic one. */
export function ruleFor(value: number, custom: CustomRules): CardRule & { custom?: boolean } {
  const c = custom[value];
  return c ? { icon: CARD_RULES[value].icon, title: c.title, text: c.text, custom: true } : CARD_RULES[value];
}

/** A deck as it may be played, or null: 0–8 of each value, 1–4 Kings, 8–52 cards. */
export function cleanDeck(raw: unknown): Record<number, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const counts = Object.fromEntries(
    VALUES.map((v) => {
      const n = Math.round(Number(r[v]) || 0);
      const max = v === KING ? DECK_LIMITS.kings.max : DECK_LIMITS.perValue;
      return [v, Math.min(max, Math.max(0, n))];
    }),
  );
  const total = VALUES.reduce((s, v) => s + counts[v], 0);
  if (counts[KING] < DECK_LIMITS.kings.min || total < DECK_LIMITS.min || total > DECK_LIMITS.max) return null;
  return counts;
}

const SUITS: Suit[] = ['hearts', 'spades', 'diamonds', 'clubs'];

/** The cards of a deck, each value's suits going round (a fifth 7 is hearts again). */
export const deckFrom = (counts: Record<number, number>): Card[] => VALUES.flatMap((value) => Array.from({ length: counts[value] ?? 0 }, (_, i) => ({ value, suit: SUITS[i % 4] }) as Card));

export const kingsIn = (deck: Card[]) => deck.filter((c) => c.value === KING).length;

/** What may be played: custom rules and decks only with Premium. */
export const allowedRules = (r: CustomRules, unlocked: (id: FeatureId) => boolean) => (unlocked('kings-cup.rules') ? cleanRules(r) : {});
export const allowedDeck = (d: unknown, unlocked: (id: FeatureId) => boolean) => (unlocked('kings-cup.deck') ? (cleanDeck(d) ?? CLASSIC_COUNTS) : CLASSIC_COUNTS);
