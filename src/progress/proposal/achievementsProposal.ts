import type { Model, PlayStats, Rarity } from './economy';

/*
 * PROPOSAL ONLY: the reworked achievement catalog (docs/SEASON_ECONOMY_PROPOSAL.md, part 2).
 *
 * Nothing in the app imports this file; the live achievements are still progress/achievements.ts
 * (local, no XP). Every condition here counts only *verified* games: game sessions the server
 * opened and closed itself (server clock, the game's minimum length, a normal end), never the
 * phone's own stats or crew list.
 */

export type Needs = 'sessions' | 'room-ledger';

export interface ProposedAchievement {
  id: string;
  name: string;
  desc: string;
  rarity: Rarity;
  /** The exact unlock condition, for the catalog table. */
  condition: string;
  /** Needs other real (registered, verified) accounts in the same game. */
  accounts: boolean;
  /** How farming is stopped. */
  guard: string;
  /** cumulative: progress shown and kept; one-time: one qualifying game. */
  kind: 'cumulative' | 'one-time';
  /** Shown as "Hidden achievement" until unlocked. */
  secret?: boolean;
  /** Already exists (same id), with this rarity proposed. */
  existing?: boolean;
  /** sessions: needs server-verified game sessions; room-ledger: also needs every room phone to report to the server. */
  needs: Needs;
  /** For the simulations: unlocked with these stats. */
  done: (s: PlayStats) => boolean;
}

const SESSION = 'Verified sessions only (server clock, game minimum, normal end).';
const ROOM =
  'Counts only distinct verified accounts that joined the lobby before the start and reported the same finished session; crew entries without an account, one account in two seats and new accounts (under 7 days or under 5 verified games) do not count.';

export const PROPOSED_ACHIEVEMENTS: ProposedAchievement[] = [
  // Common
  { id: 'first-game', name: 'First round', desc: 'Finish your first game.', rarity: 'common', condition: '1 verified game', accounts: false, guard: SESSION, kind: 'one-time', existing: true, needs: 'sessions', done: (s) => s.games >= 1 },
  { id: 'games-10', name: 'Getting started', desc: 'Finish 10 games.', rarity: 'common', condition: '10 verified games', accounts: false, guard: SESSION, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.games >= 10 },
  { id: 'tried-5', name: 'Explorer', desc: 'Finish 5 different games.', rarity: 'common', condition: 'verified games of 5 different games', accounts: false, guard: SESSION, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.tried >= 5 },
  { id: 'night-3', name: 'Proper night', desc: 'Finish 3 games on one game day.', rarity: 'common', condition: '3 verified games on one game day (10:00–10:00 UTC)', accounts: false, guard: `${SESSION} Sessions may not overlap.`, kind: 'one-time', needs: 'sessions', done: (s) => s.bestDay >= 3 },
  { id: 'categories-3', name: 'Variety', desc: 'Finish games from 3 categories.', rarity: 'common', condition: 'verified games in 3 of the 6 categories', accounts: false, guard: SESSION, kind: 'cumulative', needs: 'sessions', done: (s) => s.categories >= 3 },
  { id: 'long-5', name: 'In for the long haul', desc: 'Finish 5 long games.', rarity: 'common', condition: '5 verified long games (Pub Quiz, 5000, President, 4er, Spellbound, Party) at full length', accounts: false, guard: `${SESSION} Full length only.`, kind: 'cumulative', needs: 'sessions', done: (s) => s.longGames >= 5 },
  { id: 'room-first', name: 'Table for two', desc: 'Finish a room game with someone else.', rarity: 'common', condition: '1 verified room game with at least 1 other verified account', accounts: true, guard: ROOM, kind: 'one-time', needs: 'room-ledger', done: (s) => s.roomGames >= 1 },
  { id: 'friend-game', name: 'With friends', desc: 'Finish a room game with a friend.', rarity: 'common', condition: '1 verified room game with someone on your friend list (friends for at least 1 day)', accounts: true, guard: `${ROOM} The friendship must be older than the game.`, kind: 'one-time', needs: 'room-ledger', done: (s) => s.friends >= 1 },
  { id: 'win-1', name: 'Winner', desc: 'Win a room game against at least two others.', rarity: 'common', condition: '1 verified room win against at least 2 other verified accounts', accounts: true, guard: `${ROOM} The winner must match the reports of most players.`, kind: 'one-time', needs: 'room-ledger', done: (s) => s.roomWins >= 1 },
  { id: 'solved-1', name: 'Solved it', desc: 'Solve a solitaire.', rarity: 'common', condition: 'solve Accordion or Beat the Deck in a verified session', accounts: false, guard: `${SESSION} "Solved" is reported by the phone, so the reward stays small.`, kind: 'one-time', secret: true, needs: 'sessions', // Simulation assumption: solved once within the first 20 games.
    done: (s) => s.games >= 20 },
  // Rare
  { id: 'games-50', name: 'Seasoned', desc: 'Finish 50 games.', rarity: 'rare', condition: '50 verified games', accounts: false, guard: SESSION, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.games >= 50 },
  { id: 'games-100', name: 'Hundred club', desc: 'Finish 100 games.', rarity: 'rare', condition: '100 verified games', accounts: false, guard: SESSION, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.games >= 100 },
  { id: 'tried-15', name: 'Globetrotter', desc: 'Finish 15 different games.', rarity: 'rare', condition: 'verified games of 15 different games', accounts: false, guard: SESSION, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.tried >= 15 },
  { id: 'nights-10', name: 'Game night regular', desc: 'Play on 10 different game days.', rarity: 'rare', condition: 'verified games on 10 different game days', accounts: false, guard: `${SESSION} Game days come from the server clock.`, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.gameDays >= 10 },
  { id: 'weeks-4', name: 'Every week', desc: 'Play 3 games a week, 4 weeks in a row.', rarity: 'rare', condition: '4 calendar weeks (UTC) in a row with at least 3 verified games each', accounts: false, guard: `${SESSION} Weekly, not daily: no pressure to play every day.`, kind: 'cumulative', needs: 'sessions', done: (s) => s.weekStreak >= 4 },
  { id: 'categories-all', name: 'All-rounder', desc: 'Finish games from every category.', rarity: 'rare', condition: 'verified games in all 6 categories', accounts: false, guard: SESSION, kind: 'cumulative', needs: 'sessions', done: (s) => s.categories >= 6 },
  { id: 'long-25', name: 'Marathon', desc: 'Finish 25 long games.', rarity: 'rare', condition: '25 verified long games at full length', accounts: false, guard: `${SESSION} Full length only.`, kind: 'cumulative', needs: 'sessions', done: (s) => s.longGames >= 25 },
  { id: 'wins-10', name: 'Champion', desc: 'Win 10 room games against at least two others.', rarity: 'rare', condition: '10 verified room wins, each against at least 2 other verified accounts', accounts: true, guard: `${ROOM} At most 3 wins a day against the same group count.`, kind: 'cumulative', needs: 'room-ledger', done: (s) => s.roomWins >= 10 },
  { id: 'crew-6', name: 'Big table', desc: 'Finish a room game with 6 players.', rarity: 'rare', condition: '1 verified room game with 6 distinct verified accounts (you included)', accounts: true, guard: ROOM, kind: 'one-time', needs: 'room-ledger', done: (s) => s.maxCrew >= 6 },
  { id: 'friends-5', name: 'The crew', desc: 'Play room games with 5 different friends.', rarity: 'rare', condition: 'verified room games with 5 different accounts from your friend list', accounts: true, guard: `${ROOM} The friendship must be older than the game.`, kind: 'cumulative', needs: 'room-ledger', done: (s) => s.friends >= 5 },
  // Legendary
  { id: 'tried-all', name: 'Completionist', desc: 'Finish every game in prost!.', rarity: 'legendary', condition: 'a verified game of every game that has been in the app for at least 30 days', accounts: false, guard: `${SESSION} Full length only.`, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.tried >= 27 },
  { id: 'games-250', name: 'Lifer', desc: 'Finish 250 games.', rarity: 'legendary', condition: '250 verified games', accounts: false, guard: `${SESSION} Under the daily cap: at least several weeks.`, kind: 'cumulative', needs: 'sessions', done: (s) => s.games >= 250 },
  { id: 'weeks-12', name: 'Twelve weeks', desc: 'Play 3 games a week, 12 weeks in a row.', rarity: 'legendary', condition: '12 calendar weeks in a row with at least 3 verified games each (longer than one season)', accounts: false, guard: `${SESSION} Cannot be done inside one season.`, kind: 'cumulative', needs: 'sessions', done: (s) => s.weekStreak >= 12 },
  { id: 'big-crew', name: 'Full house', desc: 'Finish a room game with 8 players.', rarity: 'legendary', condition: '1 verified room game with 8 distinct verified accounts (you included)', accounts: true, guard: ROOM, kind: 'one-time', existing: true, needs: 'room-ledger', done: (s) => s.maxCrew >= 8 },
  { id: 'wins-50', name: 'Hall of fame', desc: 'Win 50 room games against at least two others.', rarity: 'legendary', condition: '50 verified room wins, each against at least 2 other verified accounts', accounts: true, guard: `${ROOM} At most 3 wins a day against the same group count.`, kind: 'cumulative', needs: 'room-ledger', done: (s) => s.roomWins >= 50 },
  { id: 'people-25', name: 'Social butterfly', desc: 'Play room games with 25 different people.', rarity: 'legendary', condition: 'verified room games with 25 different verified accounts', accounts: true, guard: ROOM, kind: 'cumulative', needs: 'room-ledger', done: (s) => s.people >= 25 },
];

/** XP of every proposed achievement unlocked with these stats, in this model. */
export const achievementXp = (m: Model) => (s: PlayStats) =>
  PROPOSED_ACHIEVEMENTS.filter((a) => a.done(s)).reduce((sum, a) => sum + m.achievementXp[a.rarity], 0);

/* ---------------- Who counts as a real participant ---------------- */

/** A seat in a room game, as the room's phones report it to the server. */
export interface SeatReport {
  /** The signed-in (anonymous) account of the phone in this seat; null for a crew entry typed into one phone. */
  account: string | null;
  /** Server time the account joined the session's lobby (ms). */
  joinedAt: number;
  /** Server time this account reported the session finished (ms); undefined: never reported. */
  finishedAt?: number;
}

/** What the server knows about an account. */
export interface AccountInfo {
  createdAt: number;
  /** Verified games finished before this session. */
  verifiedGames: number;
}

export const MIN_ACCOUNT_AGE_MS = 7 * 86_400_000;
export const MIN_PRIOR_GAMES = 5;

/**
 * Distinct accounts that really took part in a finished session: signed in, known to the server, at
 * least 7 days old with 5 earlier verified games (so a burst of fresh accounts made for one game
 * doesn't count), in the lobby before the start and reporting the finish. One account counts once,
 * however many seats it holds. A session that ended below the game's minimum counts nobody.
 */
export function verifiedParticipants(
  session: { startedAt: number; finishedAt: number; floorMinutes: number },
  seats: SeatReport[],
  accounts: ReadonlyMap<string, AccountInfo>,
): string[] {
  if (session.finishedAt - session.startedAt < session.floorMinutes * 60_000) return [];
  const ok = new Set<string>();
  for (const seat of seats) {
    if (!seat.account) continue;
    const info = accounts.get(seat.account);
    if (!info) continue;
    if (session.startedAt - info.createdAt < MIN_ACCOUNT_AGE_MS || info.verifiedGames < MIN_PRIOR_GAMES) continue;
    if (seat.joinedAt > session.startedAt) continue;
    if (seat.finishedAt === undefined || seat.finishedAt < session.finishedAt) continue;
    ok.add(seat.account);
  }
  return [...ok];
}
