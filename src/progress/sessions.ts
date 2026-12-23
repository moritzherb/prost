import { load, save } from '../lib/storage';
import { alreadySignedIn, CloudError, cloudOn, signedIn } from '../net/cloud';
import { enterRoom, forgetRoom, inRoom, seatOf } from './roomSession';

/*
 * Verified game sessions (supabase/migrations/20261210000000_verified_sessions.sql). The server
 * opens a session when a game starts and closes it when the game's end screen shows; it alone
 * decides from its own clock whether the game counts, its season XP and the achievements. The
 * phone sends no XP, no times and no counts.
 *
 * The first game makes this phone's guest if it has no sign-in yet (net/cloud.ts). Without a
 * connection at the start the phone keeps trying while the game runs, and the server counts from
 * then on; a finished game it could not count is said so (components/UncountedToast.tsx).
 *
 * In a room the phones share one session (roomSession.ts); where that fails, each has its own.
 */

/** Finish reports not yet delivered (the app closed or the network dropped right at the end). */
const PENDING = 'session-finish';
const PENDING_MAX = 20;
interface Pending {
  id: string;
  solved: boolean;
  /** The game (reports saved by older versions have none). */
  game?: string;
  /** The session came well after the game's start, so the server may find it too short. */
  late?: boolean;
  /** A room game: the winner's seat code. */
  winner?: string;
}

/** A finish the server took: the end screen shows what it paid (economy/GameReward.tsx). */
export interface Delivered {
  game: string | null;
  session: string;
}
const delivered = new Set<(d: Delivered) => void>();
/** Calls `fn` for each finish the server takes from now on; returns the unsubscribe. */
export function onDelivered(fn: (d: Delivered) => void) {
  delivered.add(fn);
  return () => void delivered.delete(fn);
}

/** What kept a game from counting: the CAPTCHA (net/cloud.ts), or anything else. */
export type Uncounted = 'captcha' | 'captcha-down' | 'server';
const uncounted = new Set<(why: Uncounted) => void>();
/** Calls `fn` for each finished game the server could not count; returns the unsubscribe. */
export function onUncounted(fn: (why: Uncounted) => void) {
  uncounted.add(fn);
  return () => void uncounted.delete(fn);
}
const lost = (why: Uncounted = 'server') => uncounted.forEach((fn) => fn(why));

/** First wait before trying again, doubled up to a minute. A session later than this is a late one. */
const RETRY_MS = 5000;
interface Run {
  game: string;
  at: number;
  /** The server's session, once it is open. */
  id: string | null;
  late: boolean;
  /** Why the last try for a session failed. */
  why: Uncounted;
  /** Not a game the server counts. */
  unknown: boolean;
  /** Opened when the last game ended: starting that game again starts its clock again. */
  next: boolean;
  /** A session the room's host offered. */
  offer: string | null;
  /** The room is asked once: a session shared later would start everyone's clock over. */
  asked: boolean;
  opening: Promise<void>;
}
/** The game being played on this phone. */
let live: Run | null = null;
/** The run started last: only it may open a session. */
let latest: Run | null = null;
/** A game without a final screen (open-ended decks, round after round) reached a playable end. */
let reached: string | null = null;

const pending = () =>
  load<unknown[]>(PENDING, []).filter((p): p is Pending => typeof (p as Pending | null)?.id === 'string' && typeof (p as Pending).solved === 'boolean');

/**
 * A game starts on this phone: the server opens its session (and abandons any earlier one). Saying
 * it again while the game runs changes nothing, so a round never starts the server's clock over.
 */
export function startGame(game: string, next = false) {
  if (!cloudOn || (live?.game === game && !live.next && !next)) return;
  start(game, next, null);
}

/** The room's host offers its session: from now on this phone plays in that one. */
export function joinRoomGame(game: string, id: string) {
  if (cloudOn && !(live?.offer === id)) start(game, false, id);
}

function start(game: string, next: boolean, offer: string | null) {
  reached = null;
  const run: Run = { game, at: Date.now(), id: null, late: false, why: 'server', unknown: false, next, offer, asked: false, opening: Promise.resolve() };
  live = latest = run;
  run.opening = open(run, RETRY_MS);
}

/** This phone's last session_open, on its way: taken after a join, it would give up the seat in the room's session. */
let ownOpen: Promise<unknown> = Promise.resolve();

async function open(run: Run, wait: number) {
  run.why = 'server';
  try {
    const sb = await signedIn();
    // Opening a session abandons this phone's unfinished one on the server: a finished game's report goes first.
    await flushFinishes();
    if (run.offer) await ownOpen;
    if (run !== latest) return;
    if (!pending().length) {
      if (!run.asked && inRoom()) {
        run.asked = true;
        const shared = await enterRoom(sb, run.offer, () => run === latest);
        if (run !== latest) return;
        if (shared) {
          run.id = shared;
          return;
        }
      }
      forgetRoom();
      const asked = Promise.resolve(sb.rpc('session_open', { p_game: run.game, p_room: false }));
      ownOpen = asked.catch(() => {});
      const { data, error } = await asked;
      if (!error && typeof data === 'string') {
        run.id = data;
        run.late = Date.now() - run.at >= RETRY_MS;
        return;
      }
      run.unknown = error?.code === '22023';
      if (run.unknown) return;
    }
  } catch (e) {
    // Offline, or no sign-in yet: tried again below.
    if (e instanceof CloudError && (e.kind === 'captcha' || e.kind === 'captcha-down')) run.why = e.kind;
  }
  setTimeout(() => {
    if (live === run) run.opening = open(run, Math.min(wait * 2, 60_000));
  }, wait);
}

/**
 * The game reached its normal end on this phone. The session is reported (kept until delivered),
 * and the next round gets a session of its own: at once on one phone, in a room when it starts
 * (useGameSession). `winner`: the member id of a room game's winner.
 */
export async function finishGame(game: string, solved = false, next = true, winner: string | null = null) {
  reached = null;
  const run = live;
  if (!run || run.game !== game) return;
  live = null;
  await run.opening;
  if (run.id) {
    const seat = seatOf(run.id, winner);
    save(PENDING, [...pending(), { id: run.id, solved, game, ...(run.late ? { late: true } : {}), ...(seat ? { winner: seat } : {}) }].slice(-PENDING_MAX));
    if (run === latest) forgetRoom();
  }
  else if (!run.unknown) lost(run.why);
  // (Unless another game was started meanwhile.)
  if (next && run === latest && !inRoom()) startGame(game, true);
  await flushFinishes();
}

/** A game without a final screen counts once it is left: its first finished round only marks it. */
export function reachedEnd(game: string) {
  reached = game;
}

/** Leaving a game's screen: one that reached its end without a final screen is reported now. */
export function leaveGame(game: string) {
  if (reached === game) void finishGame(game, false, false);
  else live = latest = null;
}

let flushing: Promise<void> | null = null;
/** Send the finish reports waiting on this phone. */
export function flushFinishes(): Promise<void> {
  flushing ??= (async () => {
    try {
      const sb = await alreadySignedIn();
      if (!sb) return;
      const sent = new Set<string>();
      // Read again each time: a report saved while an earlier one is on its way goes too.
      for (let p; (p = pending().find((q) => !sent.has(q.id))); ) {
        const { id, solved, game, late, winner } = p;
        sent.add(id);
        const { error } = await sb.rpc('session_finish', { p_session: id, p_completed: true, p_winner: typeof winner === 'string' ? winner : null, p_solved: solved });
        // Delivered, or the server can't take it (abandoned, deleted): off the list. A network
        // error keeps it for the next start.
        if (error && error.code !== 'P0002' && error.code !== '22P02') return;
        save(PENDING, pending().filter((q) => q.id !== id));
        if (error) lost();
        else {
          for (const fn of delivered) fn({ game: typeof game === 'string' ? game : null, session: id });
          // Opened late: whether what was left of the game was long enough shows in what it paid.
          if (late) {
            const paid = await sb.rpc('game_reward', { p_session: id });
            if (!paid.error && !paid.data) lost();
          }
        }
      }
    } catch {
      // Offline: kept for the next start.
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** The server forgot this user's sessions (Delete my data): so does this phone. */
export function forgetSessions() {
  live = null;
  forgetRoom();
  save(PENDING, []);
}
