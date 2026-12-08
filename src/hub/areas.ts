import { tx } from '../i18n';
import type { GlyphName } from '../lib/glyphs';

/*
 * The prost! Hub's five areas (spec §7.2). Each is a module of its own: an icon, a landing page and
 * an address (#/hub/<id>), which the store app's widgets and shortcuts open as prost://hub/<id>.
 */
export const HUB_AREAS = [
  { id: 'discover', name: tx('Discover'), glyph: 'star', color: '#ffc83d' },
  { id: 'profile', name: tx('My Profile'), glyph: 'person', color: '#6b95ff' },
  { id: 'friends', name: tx('Friends'), glyph: 'people', color: '#3ddc97' },
  { id: 'game-nights', name: tx('Game Nights'), glyph: 'calendar', color: '#ff8a3d' },
  { id: 'collection', name: tx('Collection & Studio'), glyph: 'cards', color: '#b49cff' },
] as const satisfies readonly { id: string; name: string; glyph: GlyphName; color: string }[];

export type HubAreaId = (typeof HUB_AREAS)[number]['id'];

export const isHubArea = (id: string | undefined): id is HubAreaId => HUB_AREAS.some((a) => a.id === id);
