import { load, save } from '../lib/storage';
import { alreadySignedIn, cloudOn } from '../net/cloud';

/*
 * Verified game sessions (supabase/migrations/20261210000000_verified_sessions.sql). The server
 * opens a session when a game starts and closes it when the game's end screen shows; it alone
 * decides from its own clock whether the game counts, its season XP and the achievements. The
 * phone sends no XP, no times and no counts.
 *
 * Only on a phone already signed in to the cloud (opening the Hub, the pass or a backup does
 * that): no account is made just for this. A game started offline isn't verified.
 *
 * shortcut: room games open a one-phone session on each phone; room sessions (session_join,
 * session_begin, a shared session id in the room state) wait for the real-device room test.
 */

/** Finish reports not yet delivered (the app closed or the network dropped right at the end). */
const PENDING = 'session-finish';
const PENDING_MAX = 20;
interface Pending {
  id: string;
  solved: boolean;
  /** The game (reports saved by older versions have none). */
  game?: string;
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

let current: { game: string; id: string } | null = null;
let opening: Promise<void> = Promise.resolve();
/** Counts startGame calls: only the latest opens a session. */
let starts = 0;
/** A game without a final screen (open-ended decks, round after round) reached a playable end. */
let reached: string | null = null;

const pending = () =>
  load<unknown[]>(PENDING, []).filter((p): p is Pending => typeof (p as Pending | null)?.id === 'string' && typeof (p as Pending).solved === 'boolean');

/** A game starts on this phone: the server opens its session (and abandons any earlier one). */
export function startGame(game: string) {
  if (!cloudOn) return;
  current = null;
  reached = null;
  const run = ++starts;
  opening = (async () => {
    const sb = await alreadySignedIn();
    if (!sb) return;
    // Opening a session abandons this phone's unfinished one on the server: a finished game's report goes first.
    await flushFinishes();
    if (run !== starts) return;
    const { data, error } = await sb.rpc('session_open', { p_game: game, p_room: false });
    current = !error && typeof data === 'string' ? { game, id: data } : null;
  })().catch(() => {
    current = null;
  });
}

/**
 * The game reached its normal end on this phone. The session is reported (kept until delivered),
 * and the next round gets a session of its own.
 */
export async function finishGame(game: string, solved = false, next = true) {
  reached = null;
  await opening;
  const s = current;
  if (!s || s.game !== game) return;
  current = null;
  save(PENDING, [...pending(), { id: s.id, solved, game }].slice(-PENDING_MAX));
  if (next) startGame(game);
  await flushFinishes();
}

/** A game without a final screen counts once it is left: its first finished round only marks it. */
export function reachedEnd(game: string) {
  reached = game;
}

/** Leaving a game's screen: one that reached its end without a final screen is reported now. */
export function leaveGame(game: string) {
  if (reached === game) void finishGame(game, false, false);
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
        const { id, solved, game } = p;
        sent.add(id);
        const { error } = await sb.rpc('session_finish', { p_session: id, p_completed: true, p_winner: null, p_solved: solved });
        // Delivered, or the server no longer knows it (abandoned, deleted): off the list. A network
        // error keeps it for the next start.
        if (error && error.code !== 'P0002') return;
        save(PENDING, pending().filter((q) => q.id !== id));
        if (!error) for (const fn of delivered) fn({ game: typeof game === 'string' ? game : null, session: id });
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
  current = null;
  save(PENDING, []);
}
