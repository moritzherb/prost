import { tx } from '../i18n';
import { load, save } from '../lib/storage';
import { grants, type Entitlement } from './entitlements';
import { getEntitlements, onEntitlements } from './store';

/*
 * Looks a user can pick: what they own comes from their entitlements (never stored), only the
 * pick is stored. A pick no longer owned (a subscription ran out) shows the free default; it
 * comes back by itself when Premium does. Looks never change a game: same cards, same rules.
 */

export type CosmeticCategory = 'card-back' | 'box' | 'dice' | 'party-world';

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
  { id: 'walnut', category: 'box', name: tx('Walnut'), requires: null },
  { id: 'ebony', category: 'box', name: tx('Ebony'), requires: 'premium' },
  { id: 'cherry', category: 'box', name: tx('Cherry'), requires: 'premium' },
  { id: 'oak', category: 'box', name: tx('Oak'), requires: 'premium' },
  { id: 'board', category: 'party-world', name: tx('The board’s own'), requires: null },
  { id: 'neon', category: 'party-world', name: tx('Neon night'), requires: 'premium' },
  { id: 'sunset', category: 'party-world', name: tx('Sunset'), requires: 'premium' },
  { id: 'forest', category: 'party-world', name: tx('Forest'), requires: 'premium' },
  { id: 'ivory', category: 'dice', name: tx('Ivory'), requires: null },
  { id: 'ruby', category: 'dice', name: tx('Ruby'), requires: 'premium' },
  { id: 'jade', category: 'dice', name: tx('Jade'), requires: 'premium' },
  { id: 'midnight', category: 'dice', name: tx('Midnight'), requires: 'premium' },
];

type RGB = [number, number, number];

/** Each dice design: the body and the pips (kept far apart in brightness, so every number reads). */
export const DICE_LOOKS: Record<string, { body: RGB; pip: RGB }> = {
  ivory: { body: [247, 244, 236], pip: [23, 21, 15] },
  ruby: { body: [178, 24, 44], pip: [252, 248, 240] },
  jade: { body: [20, 110, 82], pip: [252, 248, 240] },
  midnight: { body: [22, 30, 70], pip: [242, 204, 96] },
};

/** The picked dice design's colours (every game with dice draws with these). */
export const diceLook = (owned = getEntitlements()) => DICE_LOOKS[selectedCosmetic('dice', owned)] ?? DICE_LOOKS.ivory;

/** Each box design: the frame's wood and the flaps' wood (pale, so the burnt numbers read). */
export const BOX_WOODS: Record<string, { frame: { light: RGB; dark: RGB }; flap: { light: RGB; dark: RGB } }> = {
  walnut: { frame: { light: [170, 112, 62], dark: [86, 48, 22] }, flap: { light: [246, 222, 176], dark: [205, 157, 99] } },
  ebony: { frame: { light: [74, 56, 44], dark: [22, 15, 10] }, flap: { light: [250, 244, 230], dark: [221, 205, 178] } },
  cherry: { frame: { light: [184, 88, 56], dark: [98, 36, 20] }, flap: { light: [246, 222, 176], dark: [205, 157, 99] } },
  oak: { frame: { light: [206, 168, 112], dark: [136, 98, 56] }, flap: { light: [250, 236, 206], dark: [214, 182, 132] } },
};

/** Party worlds: the board's colours near the start and far away, and its water (as boards.ts Theme). */
export const PARTY_WORLDS: Record<string, { near: string; far: string; water: string }> = {
  neon: { near: '#2a1f4f', far: '#0f2a46', water: '#ff4fa3' },
  sunset: { near: '#ffd9a8', far: '#f08a8a', water: '#6a5acd' },
  forest: { near: '#d8ecc4', far: '#6fa36b', water: '#3f8fb5' },
};

/** The picked Party world, or null: each board's own (the free choice, or a pick no longer owned). */
export const partyWorld = (owned = getEntitlements()) => PARTY_WORLDS[selectedCosmetic('party-world', owned)] ?? null;

export const boxWoods = (owned = getEntitlements()) => BOX_WOODS[selectedCosmetic('box', owned)] ?? BOX_WOODS.walnut;

const KEY = 'cosmetics';
const DEFAULT: Record<CosmeticCategory, string> = { 'card-back': 'classic', box: 'walnut', dice: 'ivory', 'party-world': 'board' };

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
