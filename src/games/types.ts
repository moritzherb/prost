import type { ComponentType } from 'react';
import { tx } from '../i18n';
import type { Player } from '../state/AppState';

export type CategoryId = 'pregame' | 'party' | 'quick' | 'cards' | 'dice' | 'teams';

export interface Category {
  id: CategoryId;
  /** English; render with t(label). */
  label: string;
  color: string;
}

/** "2", "2–5" or "2+": how many play. */
export function playerRange(game: Pick<GameDefinition, 'minPlayers' | 'maxPlayers'>) {
  if (game.maxPlayers == null) return `${game.minPlayers}+`;
  return game.maxPlayers === game.minPlayers ? String(game.minPlayers) : `${game.minPlayers}–${game.maxPlayers}`;
}

export const CATEGORIES: Category[] = [
  { id: 'pregame', label: tx('Pregame'), color: 'var(--c-orange)' },
  { id: 'party', label: tx('Party'), color: 'var(--c-pink)' },
  { id: 'quick', label: tx('Quick'), color: 'var(--c-yellow)' },
  { id: 'cards', label: tx('Cards'), color: 'var(--c-blue)' },
  { id: 'dice', label: tx('Dice'), color: 'var(--c-mint)' },
  { id: 'teams', label: tx('Teams'), color: 'var(--c-lilac)' },
];

/** Props every game screen receives from the game shell. */
export interface GameProps {
  players: Player[];
  /** Leave the game and go back to its info page. */
  exit: () => void;
}

/**
 * One entry in the game library. To add a game: create a folder in src/games/,
 * export a GameDefinition from its index.ts, and add it to registry.ts.
 */
export interface GameDefinition {
  id: string;
  name: string;
  emoji: string;
  /** One punchy line shown on the card. */
  tagline: string;
  /** Card colour: one of the flat colour tokens, e.g. 'var(--c-yellow)'. Text on it is always dark. */
  color: string;
  /** The ink of its card backs, where a darker shade of `color` doesn't suit the table. */
  cardBack?: string;
  categories: CategoryId[];
  minPlayers: number;
  maxPlayers?: number;
  /**
   * The game picks who plays from the player list (e.g. a duel), so a longer list doesn't block it.
   * maxPlayers then only says how many play.
   */
  picksPlayers?: boolean;
  /**
   * Plays without a player list: nobody is picked or voted for, the table just talks (minPlayers
   * then only says how many it's for). With a list, the one whose turn it is shows.
   */
  playersOptional?: boolean;
  /** How hard it hits: 1 = chill, 2 = tipsy, 3 = dangerous (drinking games only). */
  intensity?: 1 | 2 | 3;
  /** How long a game takes (minutes, from–to): shown instead of the intensity for games without drinking. */
  minutes?: [number, number];
  /** Props needed besides drinks, e.g. "Deck of cards". */
  needs?: string[];
  /** Short rules, one step per entry. Shown before starting and via the ? button in-game. */
  rules: string[];
  /** The playable screen. Omit to show the game as "coming soon". */
  component?: ComponentType<GameProps>;
  /**
   * Games where every player uses their own phone (needs a room, see src/net).
   * Rendered on every phone in the room; the host's copy runs the game.
   */
  online?: ComponentType;
  /** For room games: what the ticket says about phones (default "Every phone"). English; render with t(). */
  phones?: string;
  /** Has in-game explanations that groups who know the game can switch off in Settings. */
  explains?: boolean;
  /**
   * The clean table: 'clean' always (nothing on the table is worth showing besides the game, e.g. a
   * card to read out), 'full' never (who's on and what lies in the middle are the game), else the
   * players' switch in the bar decides.
   */
  table?: 'clean' | 'full';
}
