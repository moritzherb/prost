import { tx } from '../../i18n';
import type { GlyphName } from '../../lib/glyphs';
import type { Rank } from './logic';

// Kept apart from the President screen: the profile shows them without loading the game.
export const RANK_NAME: Record<Rank, string> = {
  president: tx('President'),
  vice: tx('Vice President'),
  citizen: tx('Citizen'),
  'vice-arschloch': tx('Vice Fool'),
  arschloch: tx('Fool@rank'),
};
export const RANK_ICON: Record<Rank, GlyphName> = {
  president: 'crown',
  vice: 'medal',
  citizen: 'person',
  'vice-arschloch': 'down',
  arschloch: 'floor',
};
