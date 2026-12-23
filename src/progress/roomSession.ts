import type { SupabaseClient } from '@supabase/supabase-js';

/*
 * One verified session for a whole room (sessions.ts keeps the one of a single phone). The host
 * opens it, offers its id to the phones in the room, waits a moment for them to join on the server
 * and starts its clock; then every phone reports the same session, so the server sees who really
 * played together. The phones talk over the game channel, sealed (net/seal.ts), only with apps that
 * know this (SESSION_CAP). Whatever fails, a phone keeps a session of its own, as in a one-phone game.
 *
 * No phone learns another one's account id: a seat has a random code of its own (session_seat), and
 * the phones name the winner by it.
 *
 * shortcut: nobody asks for session_settle, so a room where half of the phones never report has no
 * counted winner; call it on a later start if that turns out to happen in real rooms.
 */

const G = 'session';
/** The offer (host) or the "I'm in" (guest) is said again this often. */
const AGAIN_MS = 1500;
/** The host waits this long for the phones in the room. */
export const GATHER_MS = 8000;
/** A guest that joined waits this long for the start, longer than the host gathers. */
export const GO_MS = 15_000;

/** Each phone's seat code by its member id (null: the server gave none, so no winner is named). */
type Seats = Record<string, string | null>;
type Msg = { g: typeof G } & ({ type: 'offer'; id: string; game: string } | { type: 'in'; id: string; seat: string | null } | { type: 'go'; id: string; seats: Seats });

/** The room this phone plays in, for as long as the game's screen is open. */
export interface RoomLink {
  host: boolean;
  code: string;
  game: string;
  me: string;
  /** Host: the other phones online whose app can share a session. */
  others: () => string[];
  /** To a member (host), or to the host (null). */
  send: (to: string | null, m: object) => void;
}

interface Room {
  id: string;
  code: string;
  game: string;
  seats: Seats;
}
const KEY = 'prost:room-session';
let link: RoomLink | null = null;
/** The session this phone is in: the host's from the offer on, a guest's from its join on. */
let room: Room | null = null;
let begun = false;
let wake = () => {};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = (x: unknown): x is string => typeof x === 'string' && UUID.test(x);
const isSeat = (x: unknown): x is string | null => x === null || isId(x);

/** Kept for this tab, so a reload in the middle of a game (phones do that) goes on with the same session. */
function keep() {
  try {
    if (room && begun) sessionStorage.setItem(KEY, JSON.stringify(room));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}
function kept(l: RoomLink): Room | null {
  try {
    const r = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Room | null;
    return r && isId(r.id) && r.code === l.code && r.game === l.game && r.seats && typeof r.seats === 'object' ? r : null;
  } catch {
    return null;
  }
}

export const inRoom = () => link !== null;

export function setRoomLink(l: RoomLink | null) {
  // The host leaving its game ends it for everyone. A guest may come back to it.
  if (!l && link?.host) forgetRoom();
  link = l;
  wake();
}

/** This phone is no longer in the room's session (reported, or playing something else). */
export function forgetRoom() {
  room = null;
  begun = false;
  keep();
}

/** The seat code of a member in this session. */
export const seatOf = (session: string, member: string | null) => (member !== null && room?.id === session ? (room.seats[member] ?? null) : null);

/** Until something is heard, at most `ms`. */
const pause = (ms: number) =>
  new Promise<void>((done) => {
    const id = setTimeout(done, ms);
    wake = () => {
      clearTimeout(id);
      done();
    };
  });

const go = (r: Room): Msg => ({ g: G, type: 'go', id: r.id, seats: r.seats });

/** A message from another phone. `join`: the host offers a session (guests). */
export function roomMessage(data: unknown, from: string | null, join: (id: string) => void) {
  const m = data as Msg | null;
  if (!link || typeof m !== 'object' || m?.g !== G || !isId(m.id)) return;
  if (link.host) {
    if (m.type !== 'in' || !from || room?.id !== m.id || !isSeat(m.seat)) return;
    const news = room.seats[from] !== m.seat;
    room.seats[from] = m.seat;
    if (begun) {
      keep();
      // One more seat than the others know of: everyone hears it.
      for (const to of news ? Object.keys(room.seats) : [from]) if (to !== link.me) link.send(to, go(room));
    }
    wake();
  } else if (from === null) {
    if (m.type === 'offer' && m.game === link.game && room?.id !== m.id) join(m.id);
    if (m.type === 'go' && room?.id === m.id && m.seats && typeof m.seats === 'object') {
      room.seats = Object.fromEntries(Object.entries(m.seats).filter(([who, seat]) => who.length <= 64 && isSeat(seat)).slice(0, 16));
      begun = true;
      keep();
      wake();
    }
  }
}

/** This phone's seat code; null from a server without them (20270108000000_session_seat_codes.sql). */
async function mySeat(sb: SupabaseClient, id: string) {
  const { data } = await sb.rpc('session_seat', { p_session: id });
  return isId(data) ? data : null;
}

/**
 * This phone's session with the room: its id, or null for one of its own. `offer`: the id the host
 * offered. `on`: whether this game is still the one being played.
 */
export async function enterRoom(sb: SupabaseClient, offer: string | null, on: () => boolean): Promise<string | null> {
  const l = link;
  if (!l) return null;
  const still = () => on() && link === l;
  return l.host ? hostRoom(sb, l, still) : guestRoom(sb, l, offer, still);
}

async function hostRoom(sb: SupabaseClient, l: RoomLink, still: () => boolean) {
  const before = kept(l);
  if (before) {
    room = before;
    begun = true;
    return room.id;
  }
  if (!l.others().length) return null;
  const { data, error } = await sb.rpc('session_open', { p_game: l.game, p_room: true });
  if (error || !isId(data) || !still()) return null;
  const mine: Room = { id: data, code: l.code, game: l.game, seats: {} };
  room = mine;
  begun = false;
  for (const until = Date.now() + GATHER_MS; still() && Date.now() < until; ) {
    const out = l.others().filter((m) => !(m in mine.seats));
    if (!out.length) break;
    for (const m of out) l.send(m, { g: G, type: 'offer', id: mine.id, game: l.game } satisfies Msg);
    await pause(AGAIN_MS);
  }
  if (!still() || !Object.keys(mine.seats).length) return null;
  mine.seats[l.me] = await mySeat(sb, mine.id);
  const { error: failed } = await sb.rpc('session_begin', { p_session: mine.id });
  if (failed || !still()) return null;
  begun = true;
  keep();
  for (const m of Object.keys(mine.seats)) if (m !== l.me) l.send(m, go(mine));
  return mine.id;
}

async function guestRoom(sb: SupabaseClient, l: RoomLink, offer: string | null, still: () => boolean) {
  const before = offer ? null : kept(l);
  const id = offer ?? before?.id;
  if (!id) return null;
  room = before ?? { id, code: l.code, game: l.game, seats: {} };
  begun = false;
  if (offer) {
    const { error } = await sb.rpc('session_join', { p_session: id });
    if (error) return null;
  }
  const seat = await mySeat(sb, id);
  for (const until = Date.now() + GO_MS; still() && !begun && Date.now() < until; ) {
    l.send(null, { g: G, type: 'in', id, seat } satisfies Msg);
    await pause(AGAIN_MS);
  }
  return still() && begun && room?.id === id ? id : null;
}
