// Messages between phones. The host phone is the boss: guests talk only to the host,
// the host keeps the truth (who's in, game state) and sends it out.

export interface Profile {
  /** Stable per phone, so a phone that drops out and reconnects keeps its seat. */
  clientId: string;
  name: string;
  avatar: string;
  color: string;
  /** A small photo (a JPEG data URL, about 4 kB), shown instead of the emoji. */
  photo?: string;
  /** What this phone's app can do (missing: an app from before capabilities). */
  caps?: string[];
}

/**
 * Plays a game's Premium room rules: an older app would play them by the classic rules. One per
 * set of rules: a new game's rules (or new rules for a game) get a new one, so a phone from before
 * them never counts as able to play them.
 */
export const RULES_CAP = 'rules-1'; // Fuck the Dealer, Palace, President, Arschloch (batch 5)
export const ROOM_CAPS = { trash: 'rules-trash-1', 'rat-screw': 'rules-ers-1', 'color-clash': 'rules-clash-1', spellbound: 'rules-spell-1', vierer: 'rules-vierer-1', 'pub-quiz': 'rules-quiz-1', speed: 'rules-speed-1', 'five-thousand': 'rules-5000-1', spit: 'rules-spit-1' } as const;
export const CAPS = [RULES_CAP, ...Object.values(ROOM_CAPS)];

/** Capabilities a phone says it has, as the host keeps them (short known-looking strings only). */
export const cleanCaps = (raw: unknown) => (Array.isArray(raw) ? raw.filter((c): c is string => typeof c === 'string' && /^[a-z0-9-]{1,32}$/.test(c)).slice(0, 64) : undefined);

/** Members whose app can't play Premium room rules (they'd play the classic ones). */
export const outdated = (members: Pick<Member, 'caps' | 'name'>[], cap: string = RULES_CAP) => members.filter((m) => !m.caps?.includes(cap));

export interface Member extends Omit<Profile, 'clientId'> {
  /** The member's clientId. */
  id: string;
  host: boolean;
  online: boolean;
}

/** Guest → host */
export type ToHost =
  | { t: 'hello'; profile: Profile }
  | { t: 'cheers' }
  /** Leaving for good (Leave room): off the member list, not just offline. */
  | { t: 'leave' }
  /** Who's in, again (the host answers with 'lobby'): a guest that missed a change catches up. */
  | { t: 'sync' }
  /** Anything a game wants to tell the host (a move, an answer). */
  | { t: 'game'; data: unknown };

/** Host → guest */
export type ToGuest =
  /** `game`: id of the game the host has running in this room, or null in the lobby. */
  | { t: 'lobby'; code: string; members: Member[]; game: string | null }
  | { t: 'cheers'; from: string }
  /** Anything a game wants to tell one or all guests (state, a private hand). */
  | { t: 'game'; data: unknown }
  | { t: 'bye'; reason: 'closed' | 'removed' };

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I mix-ups

export function newRoomCode(length = 4) {
  return Array.from({ length }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
}

/** Cleans up whatever someone typed: lowercase, spaces, dashes. */
export function normalizeCode(input: string) {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export const peerIdFor = (code: string) => `prost-room-${code}`;
