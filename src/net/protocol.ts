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
/**
 * Seals game messages (seal.ts): only such a phone gets a game with private hands. The host takes it
 * off a phone whose link to it isn't sealed (an old app, or no encryption there).
 */
export const SEALED_CAP = 'sealed-1';
/** Shares one verified session with the room (progress/roomSession.ts). */
export const SESSION_CAP = 'session-1';
export const CAPS = [RULES_CAP, ...Object.values(ROOM_CAPS), SEALED_CAP, SESSION_CAP];
/** What this phone says it can do: without encryption here, no sealed games. */
export const capsWith = (canSeal: boolean) => (canSeal ? CAPS : CAPS.filter((c) => c !== SEALED_CAP));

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
  /** `key`: this phone's public key (seal.ts); missing from an old app. */
  | { t: 'hello'; profile: Profile; key?: string }
  /** A phone that seals: its key only, nothing about who it is until that's sealed (seal.ts). */
  | { t: 'hi'; key: string }
  /** Any of these, sealed for the host (seal.ts). */
  | { t: 'sealed'; x: unknown }
  | { t: 'cheers' }
  /** Leaving for good (Leave room): off the member list, not just offline. */
  | { t: 'leave' }
  /** Who's in, again (the host answers with 'lobby'): a guest that missed a change catches up. */
  /** `have`: a short hash of the member list this phone shows; the host answers only with another one. */
  | { t: 'sync'; have?: string }
  /** Anything a game wants to tell the host (a move, an answer). */
  | { t: 'game'; data: unknown };

/** Host → guest */
export type ToGuest =
  /** `game`: id of the game the host has running in this room, or null in the lobby. */
  /** `key`: the host's public key (seal.ts); missing from an old app. */
  | { t: 'lobby'; code: string; members: Member[]; game: string | null; key?: string }
  /** Any of these, sealed for this guest (seal.ts). */
  | { t: 'sealed'; x: unknown }
  /** The answer to 'hi': the host's public key, nothing else. */
  | { t: 'key'; key: string }
  | { t: 'cheers'; from: string }
  /** Anything a game wants to tell one or all guests (state, a private hand). */
  | { t: 'game'; data: unknown }
  | { t: 'bye'; reason: 'closed' | 'removed' | 'locked' };

/**
 * Room games where a phone may not see everything (hands, a deck, answers): their messages only go
 * over sealed links. An old app's link gets none of them and none of its game messages are taken.
 * The two games left out show every phone the same, open state.
 */
export const OPEN_GAMES: readonly string[] = ['five-thousand', 'cross-out'];
export const sealedOnly = (game: string | null) => !!game && !OPEN_GAMES.includes(game);

const text = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null);
/** A profile from another phone, as the host keeps it: known fields of sane size only, else null. */
export function cleanProfile(raw: unknown): Profile | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const clientId = text(p.clientId, 64);
  const name = text(p.name, 40);
  const avatar = text(p.avatar, 32);
  const color = text(p.color, 32);
  if (!clientId || !/^[\w-]+$/.test(clientId) || name == null || avatar == null || color == null) return null;
  const photo = typeof p.photo === 'string' && p.photo.startsWith('data:image/') && p.photo.length < 16_000 ? p.photo : undefined;
  return { clientId, name, avatar, color, ...(photo ? { photo } : {}), ...(p.caps !== undefined ? { caps: cleanCaps(p.caps) } : {}) };
}

/** A guest's message, if it has the shape of one; anything else is dropped before it's looked at. */
export function cleanToHost(raw: unknown): ToHost | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  switch (m.t) {
    case 'hello': {
      const profile = cleanProfile(m.profile);
      if (!profile || (m.key !== undefined && typeof m.key !== 'string')) return null;
      return { t: 'hello', profile, ...(m.key !== undefined ? { key: m.key as string } : {}) };
    }
    case 'hi':
      return typeof m.key === 'string' ? { t: 'hi', key: m.key } : null;
    case 'sealed':
      return 'x' in m ? { t: 'sealed', x: m.x } : null;
    case 'sync':
      return typeof m.have === 'string' ? { t: 'sync', have: m.have } : { t: 'sync' };
    case 'cheers':
    case 'leave':
      return { t: m.t };
    case 'game':
      return 'data' in m ? { t: 'game', data: m.data } : null;
    default:
      return null;
  }
}

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I mix-ups

export function newRoomCode(length = 4) {
  return Array.from({ length }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('');
}

/** Cleans up whatever someone typed: lowercase, spaces, dashes. */
export function normalizeCode(input: string) {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export const peerIdFor = (code: string) => `prost-room-${code}`;
