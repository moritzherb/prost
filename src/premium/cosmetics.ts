import { tx } from '../i18n';
import { load, save } from '../lib/storage';
import { grants, type Entitlement } from './entitlements';
import { getEntitlements, onEntitlements } from './store';

/*
 * Looks a user can pick: what they own comes from their entitlements (never stored), only the
 * pick is stored. A pick no longer owned (a subscription ran out) shows the free default; it
 * comes back by itself when Premium does. Looks never change a game: same cards, same rules.
 */

export type CosmeticCategory = 'card-back';

export interface Cosmetic {
  id: string;
  category: CosmeticCategory;
  /** English; render with t(). */
  name: string;
  /** null: free for everyone. */
  requires: Entitlement | null;
}

export const COSMETICS: Cosmetic[] = [
  { id: 'classic', category: 'card-back', name: tx('Classic'), requires: null },
  { id: 'neon', category: 'card-back', name: tx('Neon'), requires: 'premium' },
  { id: 'velvet', category: 'card-back', name: tx('Velvet'), requires: 'premium' },
  { id: 'gold', category: 'card-back', name: tx('Gold'), requires: 'premium' },
  { id: 'night', category: 'card-back', name: tx('Night sky'), requires: 'premium' },
];

const KEY = 'cosmetics';
const DEFAULT: Record<CosmeticCategory, string> = { 'card-back': 'classic' };

export const owns = (c: Cosmetic, owned: ReadonlySet<Entitlement>) => c.requires == null || grants(owned, c.requires);

const find = (category: CosmeticCategory, id: unknown) => COSMETICS.find((c) => c.category === category && c.id === id);

function picks(): Partial<Record<CosmeticCategory, string>> {
  const raw = load<unknown>(KEY, {});
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Partial<Record<CosmeticCategory, string>>) : {};
}

/** What shows: the pick if it's owned, else the free default. */
export function selectedCosmetic(category: CosmeticCategory, owned = getEntitlements()): string {
  const c = find(category, picks()[category]);
  return c && owns(c, owned) ? c.id : DEFAULT[category];
}

/** Pick a look; false (and nothing stored) when it isn't owned. */
export function selectCosmetic(category: CosmeticCategory, id: string, owned = getEntitlements()): boolean {
  const c = find(category, id);
  if (!c || !owns(c, owned)) return false;
  save(KEY, { ...picks(), [category]: id });
  applyCosmetics(owned);
  return true;
}

/** Put the looks on the page (CSS in styles/premium.css reads html[data-card-back]). */
export function applyCosmetics(owned = getEntitlements()) {
  if (typeof document === 'undefined') return;
  const back = selectedCosmetic('card-back', owned);
  if (back === DEFAULT['card-back']) delete document.documentElement.dataset.cardBack;
  else document.documentElement.dataset.cardBack = back;
}

/** On start: show the looks, and again whenever what's owned changes. */
export function watchCosmetics() {
  applyCosmetics();
  return onEntitlements(() => applyCosmetics());
}
