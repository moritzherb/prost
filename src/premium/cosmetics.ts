import { tx } from '../i18n';
import { load, save } from '../lib/storage';
import { grants, type Entitlement } from './entitlements';
import { getEntitlements, onEntitlements } from './store';

/*
 * Looks a user can pick: what they own comes from their entitlements (never stored), only the
 * pick is stored. A pick no longer owned (a subscription ran out) shows the free default; it
 * comes back by itself when Premium does. Looks never change a game: same cards, same rules.
 */

export type CosmeticCategory = 'card-back' | 'box' | 'dice' | 'party-world' | 'table' | 'throw' | 'reveal' | 'wheel' | 'talk-card' | 'ttt' | 'fantasy' | 'quiz' | 'race-figure' | 'race-track' | 'race-show';

export interface Cosmetic {
  id: string;
  category: CosmeticCategory;
  /** English; render with t(). */
  name: string;
  /** null: free for everyone. */
  requires: Entitlement | null;
}

/** Bought with Dice only: Premium doesn't have it (the owner's wish: some looks have to be played for). One of every kind. */
const dice = (category: CosmeticCategory, id: string): Entitlement => `shop_item:${category}.${id}`;

export const COSMETICS: Cosmetic[] = [
  { id: 'classic', category: 'card-back', name: tx('Classic'), requires: null },
  { id: 'neon', category: 'card-back', name: tx('Neon'), requires: 'premium' },
  { id: 'velvet', category: 'card-back', name: tx('Velvet'), requires: 'premium' },
  { id: 'gold', category: 'card-back', name: tx('Gold'), requires: 'premium' },
  { id: 'night', category: 'card-back', name: tx('Night sky'), requires: dice('card-back', 'night') },
  { id: 'walnut', category: 'box', name: tx('Walnut'), requires: null },
  { id: 'ebony', category: 'box', name: tx('Ebony'), requires: 'premium' },
  { id: 'cherry', category: 'box', name: tx('Cherry'), requires: dice('box', 'cherry') },
  { id: 'oak', category: 'box', name: tx('Oak'), requires: 'premium' },
  { id: 'board', category: 'party-world', name: tx('The board’s own'), requires: null },
  { id: 'neon', category: 'party-world', name: tx('Neon night'), requires: 'premium' },
  { id: 'sunset', category: 'party-world', name: tx('Sunset'), requires: dice('party-world', 'sunset') },
  { id: 'forest', category: 'party-world', name: tx('Forest'), requires: 'premium' },
  { id: 'own', category: 'table', name: tx('Each game’s own'), requires: null },
  { id: 'felt', category: 'table', name: tx('Green felt'), requires: 'premium' },
  { id: 'velvet', category: 'table', name: tx('Red velvet'), requires: 'premium' },
  { id: 'bar', category: 'table', name: tx('Bar top'), requires: 'premium' },
  { id: 'midnight-table', category: 'table', name: tx('Midnight'), requires: dice('table', 'midnight-table') },
  { id: 'pig', category: 'throw', name: tx('Pigs@figures'), requires: null },
  { id: 'cow', category: 'throw', name: tx('Cows'), requires: 'premium' },
  { id: 'duck', category: 'throw', name: tx('Ducks'), requires: 'premium' },
  { id: 'frog', category: 'throw', name: tx('Frogs'), requires: dice('throw', 'frog') },
  { id: 'ivory', category: 'dice', name: tx('Ivory'), requires: null },
  { id: 'ruby', category: 'dice', name: tx('Ruby'), requires: 'premium' },
  { id: 'jade', category: 'dice', name: tx('Jade'), requires: 'premium' },
  { id: 'midnight', category: 'dice', name: tx('Midnight'), requires: dice('dice', 'midnight') },
  { id: 'classic', category: 'wheel', name: tx('Classic'), requires: null },
  { id: 'neon', category: 'wheel', name: tx('Neon'), requires: 'premium' },
  { id: 'gold', category: 'wheel', name: tx('Gold'), requires: 'premium' },
  { id: 'candy', category: 'wheel', name: tx('Candy'), requires: dice('wheel', 'candy') },
  { id: 'classic', category: 'talk-card', name: tx('Classic'), requires: null },
  { id: 'neon', category: 'talk-card', name: tx('Neon'), requires: 'premium' },
  { id: 'paper', category: 'talk-card', name: tx('Paper'), requires: dice('talk-card', 'paper') },
  { id: 'gold', category: 'talk-card', name: tx('Gold'), requires: 'premium' },
  { id: 'classic', category: 'ttt', name: tx('Classic'), requires: null },
  { id: 'neon', category: 'ttt', name: tx('Neon'), requires: 'premium' },
  { id: 'wood', category: 'ttt', name: tx('Wood'), requires: 'premium' },
  { id: 'minimal', category: 'ttt', name: tx('Minimal'), requires: 'premium' },
  { id: 'dark', category: 'ttt', name: tx('Dark'), requires: dice('ttt', 'dark') },
  { id: 'classic', category: 'fantasy', name: tx('Classic'), requires: null },
  { id: 'dark', category: 'fantasy', name: tx('Dark Magic'), requires: 'premium' },
  { id: 'elemental', category: 'fantasy', name: tx('Elemental'), requires: dice('fantasy', 'elemental') },
  { id: 'medieval', category: 'fantasy', name: tx('Medieval'), requires: 'premium' },
  { id: 'classic', category: 'quiz', name: tx('Classic'), requires: null },
  { id: 'neon', category: 'quiz', name: tx('Neon'), requires: 'premium' },
  { id: 'retro', category: 'quiz', name: tx('Retro'), requires: dice('quiz', 'retro') },
  { id: 'gold', category: 'quiz', name: tx('Gold'), requires: 'premium' },
  { id: 'aces', category: 'race-figure', name: tx('Aces'), requires: null },
  { id: 'horses', category: 'race-figure', name: tx('Horses'), requires: 'premium' },
  { id: 'cars', category: 'race-figure', name: tx('Race cars'), requires: 'premium' },
  { id: 'dogs', category: 'race-figure', name: tx('Dogs'), requires: 'premium' },
  { id: 'cats', category: 'race-figure', name: tx('Cats'), requires: dice('race-figure', 'cats') },
  { id: 'classic', category: 'race-track', name: tx('Classic'), requires: null },
  { id: 'turf', category: 'race-track', name: tx('Turf'), requires: 'premium' },
  { id: 'circuit', category: 'race-track', name: tx('Circuit'), requires: 'premium' },
  { id: 'park', category: 'race-track', name: tx('Dog park'), requires: dice('race-track', 'park') },
  { id: 'classic', category: 'race-show', name: tx('Classic'), requires: null },
  { id: 'sportscaster', category: 'race-show', name: tx('Sportscaster'), requires: 'premium' },
  { id: 'posh', category: 'race-show', name: tx('Posh'), requires: 'premium' },
  { id: 'arcade', category: 'race-show', name: tx('Arcade'), requires: dice('race-show', 'arcade') },
  { id: 'flip', category: 'reveal', name: tx('Flip'), requires: null },
  { id: 'spin', category: 'reveal', name: tx('Spin'), requires: 'premium' },
  { id: 'drop', category: 'reveal', name: tx('Drop'), requires: dice('reveal', 'drop') },
  { id: 'zoom', category: 'reveal', name: tx('Pop'), requires: 'premium' },
];

/**
 * How a drawn card shows itself (Kings Cup, Klatschen): keyframes for the card's inner side, which
 * starts face down (rotateY 180) and ends face up (360). `flight`: it also flies out of its place
 * on the table first. Reduced motion skips all of them.
 */
export const REVEALS: Record<string, { frames: Keyframe[]; duration: number; easing: string; flight: boolean }> = {
  // Exactly the classic Kings Cup flip.
  flip: { frames: [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(360deg)' }], duration: 650, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', flight: true },
  spin: { frames: [{ transform: 'rotateZ(-30deg) scale(0.7) rotateY(-180deg)' }, { transform: 'rotateZ(0deg) scale(1) rotateY(360deg)' }], duration: 950, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', flight: true },
  drop: {
    frames: [
      { transform: 'translateY(-70vh) rotateY(180deg)' },
      { transform: 'translateY(0) rotateY(180deg)', offset: 0.55 },
      { transform: 'translateY(-5%) rotateY(270deg)', offset: 0.78 },
      { transform: 'translateY(0) rotateY(360deg)' },
    ],
    duration: 900,
    easing: 'ease-out',
    flight: false,
  },
  zoom: {
    frames: [
      { transform: 'scale(0.15) rotateY(180deg)', opacity: 0 },
      { transform: 'scale(1.12) rotateY(340deg)', opacity: 1, offset: 0.7 },
      { transform: 'scale(1) rotateY(360deg)' },
    ],
    duration: 750,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    flight: false,
  },
};

type RGB = [number, number, number];

/** Each dice design: the body and the pips (kept far apart in brightness, so every number reads). */
export const DICE_LOOKS: Record<string, { body: RGB; pip: RGB }> = {
  ivory: { body: [247, 244, 236], pip: [23, 21, 15] },
  ruby: { body: [178, 24, 44], pip: [252, 248, 240] },
  jade: { body: [20, 110, 82], pip: [252, 248, 240] },
  midnight: { body: [22, 30, 70], pip: [242, 204, 96] },
};

const hex = (c: RGB) => `rgb(${c.join(',')})`;
const shadeRgb = (c: RGB, k: number): RGB => c.map((v) => Math.round(Math.min(255, Math.max(0, v * k)))) as RGB;

/**
 * A dice design as CSS custom properties, for the dice drawn in HTML/SVG (5000, Mäxchen). Ivory:
 * none (the games' own look). On a coloured die the red faces and the 1 use the pip colour too.
 */
export function diceVars(id: string): Record<string, string> {
  const d = DICE_LOOKS[id];
  if (!d || id === 'ivory') return {};
  return {
    '--die-face': hex(d.body),
    '--die-side': hex(shadeRgb(d.body, 0.82)),
    '--die-ink': hex(d.pip),
    '--die-ink-red': hex(d.pip),
    '--die-pip': hex(d.pip),
    '--die-pip-one': hex(d.pip),
  };
}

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

/** Throw characters for Schweinerei: the same rubber figure, painted (same shape, same odds). */
export const THROW_LOOKS: Record<string, { kind: 'pig' | 'cow' | 'duck' | 'frog'; body: [string, string, string]; limb: [string, string]; snout: [string, string]; outline: string; spots?: string }> = {
  // The pigs exactly as they always were.
  pig: { kind: 'pig', body: ['#f8bfcb', '#f0a5b6', '#de8299'], limb: ['#f2aabb', '#d4778f'], snout: ['#f7b9c7', '#e08aa0'], outline: '#cf6684' },
  cow: { kind: 'cow', body: ['#ffffff', '#f1f0ec', '#d9d6cf'], limb: ['#f3c1b6', '#d69b8e'], snout: ['#f6c9c0', '#dd9f92'], outline: '#9b958a', spots: '#2b2b30' },
  duck: { kind: 'duck', body: ['#ffe680', '#ffd84a', '#efb71a'], limb: ['#ffb347', '#e8891a'], snout: ['#ffb347', '#e8891a'], outline: '#c88a10' },
  frog: { kind: 'frog', body: ['#9be28a', '#6fcf5b', '#46a83b'], limb: ['#7bd46a', '#3d8f33'], snout: ['#8fdb7d', '#4fae42'], outline: '#2f7a28' },
};

/** The picked throw character's paint (pigs unless another is picked and owned). */
export const throwLook = (owned = getEntitlements()) => THROW_LOOKS[selectedCosmetic('throw', owned)] ?? THROW_LOOKS.pig;

/** The picked card reveal (the classic flip unless another is picked and owned). */
export const revealLook = (owned = getEntitlements()) => REVEALS[selectedCosmetic('reveal', owned)] ?? REVEALS.flip;

/** How the Who Drinks? wheel ticks: its sound and how much it slows down (the classic one: tick, 1). */
export const WHEELS: Record<string, { sound: 'tick' | 'pop'; slow: number }> = {
  classic: { sound: 'tick', slow: 1 },
  neon: { sound: 'tick', slow: 0.8 },
  gold: { sound: 'pop', slow: 1.25 },
  candy: { sound: 'pop', slow: 1 },
};
export const wheelLook = (owned = getEntitlements()) => WHEELS[selectedCosmetic('wheel', owned)] ?? WHEELS.classic;

/** Horse Race: what runs in the lanes instead of the Aces (each still in its suit). */
export const RACE_FIGURES: Record<string, string> = { horses: '🐎', cars: '🏎️', dogs: '🐕', cats: '🐈' };

export const boxWoods = (owned = getEntitlements()) => BOX_WOODS[selectedCosmetic('box', owned)] ?? BOX_WOODS.walnut;

const KEY = 'cosmetics';
const DEFAULT: Record<CosmeticCategory, string> = { 'card-back': 'classic', box: 'walnut', dice: 'ivory', 'party-world': 'board', table: 'own', throw: 'pig', reveal: 'flip', wheel: 'classic', 'talk-card': 'classic', ttt: 'classic', fantasy: 'classic', quiz: 'classic', 'race-figure': 'aces', 'race-track': 'classic', 'race-show': 'classic' };

export const owns = (c: Cosmetic, owned: ReadonlySet<Entitlement>) => c.requires == null || grants(owned, c.requires) || owned.has(`shop_item:${shopId(c)}`);

/** A look's id in the shop: one made for the shop names its own; any other is "<category>.<id>" (two categories have a Gold). */
export const shopId = (c: Cosmetic) => (c.requires?.startsWith('shop_item:') ? c.requires.slice('shop_item:'.length) : `${c.category}.${c.id}`);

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
  const root = document.documentElement;
  if (back === DEFAULT['card-back']) delete root.dataset.cardBack;
  else root.dataset.cardBack = back;
  // Dice in HTML/SVG games: the design's colours as custom properties (none for ivory).
  for (const name of Object.keys(diceVars('ruby'))) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(diceVars(selectedCosmetic('dice', owned)))) root.style.setProperty(name, value);
  // Looks drawn in CSS (styles/premium.css reads these): the wheel and the talking games' cards.
  for (const cat of ['wheel', 'talk-card', 'ttt', 'fantasy', 'quiz', 'race-track', 'race-show'] as const) {
    const pick = selectedCosmetic(cat, owned);
    const key = cat.replace(/-(\w)/g, (_, x: string) => x.toUpperCase());
    if (pick === DEFAULT[cat]) delete root.dataset[key];
    else root.dataset[key] = pick;
  }
  const table = selectedCosmetic('table', owned);
  if (table === DEFAULT.table) delete root.dataset.table;
  else root.dataset.table = table;
}

/** On start: show the looks, and again whenever what's owned changes. */
export function watchCosmetics() {
  applyCosmetics();
  return onEntitlements(() => applyCosmetics());
}
