import { tx } from '../i18n';
import type { GlyphName } from '../lib/glyphs';

/*
 * The prost Hub's five areas (spec §7.2). Each is a module of its own: an icon, a landing page and
 * an address (#/hub/<id>), which the store app's widgets and shortcuts open as prost://hub/<id>.
 */
export const HUB_AREAS = [
  { id: 'game-nights', name: tx('Game Nights'), glyph: 'calendar', color: '#ff8a3d' },
  { id: 'profile', name: tx('My Profile'), glyph: 'person', color: '#6b95ff' },
  { id: 'friends', name: tx('Friends'), glyph: 'people', color: '#3ddc97' },
  { id: 'discover', name: tx('Discover'), glyph: 'star', color: '#ffc83d' },
  { id: 'collection', name: tx('Collection & Studio'), glyph: 'cards', color: '#b49cff' },
] as const satisfies readonly { id: string; name: string; glyph: GlyphName; color: string }[];

export type HubAreaId = (typeof HUB_AREAS)[number]['id'];

export const isHubArea = (id: string | undefined): id is HubAreaId => HUB_AREAS.some((a) => a.id === id);

/** Pages inside the Hub that aren't tiles of their own (reached from Discover and My Profile). */
export const HUB_PAGES = ['achievements', 'pass', 'store', 'coins', 'shop'] as const;
export type HubPageId = (typeof HUB_PAGES)[number];

/** Whether #/hub/<id> (or prost://hub/<id>) names something the Hub shows. */
export const isHubPath = (id: string | undefined): id is HubAreaId | HubPageId => isHubArea(id) || HUB_PAGES.includes(id as HubPageId);
