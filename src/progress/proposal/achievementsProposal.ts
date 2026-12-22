import type { Model, PlayStats, Rarity } from './economy';

/*
 * The achievement catalog with its audit (docs/SEASON_ECONOMY_PROPOSAL.md, part 4). The server
 * evaluates these conditions (private.evaluate_achievements in
 * supabase/migrations/20261210000000_verified_sessions.sql, which seeds the same ids, rarities and
 * tiers); the app shows what the server decided (progress/achievements.ts). Every condition counts
 * only *verified* games: game sessions the server opened and closed itself (server clock, the
 * game's minimum length, a normal end), never the phone's own stats or crew list.
 */

export type Needs = 'sessions' | 'room-ledger';

/**
 * How much proof of other people an achievement needs. Stronger tiers only for what can be farmed
 * with extra accounts and pays the most; none of them collects personal data.
 */
export type Tier = 'solo' | 'room' | 'established' | 'strong';

export const TIERS: Record<Tier, { name: string; rule: string; minAgeDays: number; minPriorGames: number; minGameDays: number; linked: boolean }> = {
  solo: {
    name: 'Solo session',
    rule: 'Only this account\'s own verified sessions (server clock, the game\'s minimum length, a normal end). No other accounts.',
    minAgeDays: 0,
    minPriorGames: 0,
    minGameDays: 0,
    linked: false,
  },
  room: {
    name: 'Room, basic',
    rule: 'Other distinct signed-in accounts in the same room session: in the lobby before the start, each reporting a completed finish no sooner than the game\'s minimum length. Crew names typed into one phone never count; one account counts once.',
    minAgeDays: 0,
    minPriorGames: 0,
    minGameDays: 0,
    linked: false,
  },
  established: {
    name: 'Room, established accounts',
    rule: 'Room, basic, and every counted other account is at least 7 days old with at least 5 earlier verified games.',
    minAgeDays: 7,
    minPriorGames: 5,
    minGameDays: 0,
    linked: false,
  },
  strong: {
    name: 'Room, strong',
    rule: 'Room, basic, and every counted other account is at least 14 days old with at least 10 earlier verified games on at least 3 different game days; the unlocking account is linked to Sign in with Apple or Google (hybrid option, owner decision).',
    minAgeDays: 14,
    minPriorGames: 10,
    minGameDays: 3,
    linked: true,
  },
};

export interface ProposedAchievement {
  id: string;
  name: string;
  desc: string;
  rarity: Rarity;
  /** The exact unlock condition, for the catalog table. */
  condition: string;
  /** Needs other real (registered, verified) accounts in the same game. */
  accounts: boolean;
  /** Verification tier for the other accounts (TIERS). */
  tier: Tier;
  /** How farming is stopped, beyond the tier. */
  guard: string;
  /** The attacks that matter for this one, and what stops each. */
  exploits: string;
  /** Farming risk left once the guard is in place. */
  risk: 'low' | 'medium' | 'high';
  /** Implementation status on this branch (the migration is not applied anywhere). */
  today: string;
  /** cumulative: progress shown and kept; one-time: one qualifying game. */
  kind: 'cumulative' | 'one-time';
  /** Shown as "Hidden achievement" until unlocked. */
  secret?: boolean;
  /** Already exists (same id), with this rarity proposed. */
  existing?: boolean;
  /** sessions: needs server-verified game sessions; room-ledger: also needs every room phone to report to the server. */
  needs: Needs;
  /** Pays no XP (Dice Coins or nothing instead, E13): left out of the XP simulations. */
  noXp?: true;
  /** For the simulations: unlocked with these stats. */
  done: (s: PlayStats) => boolean;
}

const LOCAL = 'Server-evaluated from verified plays; was local before (now shown only once the server unlocks it). Tested locally (PGlite).';
const NEW = 'Server-evaluated from verified plays. Tested locally (PGlite).';
const NEW_ROOM = 'Server-evaluated from room seats and plays. Tested locally (PGlite); the app does not open room sessions yet (blocked on the real-device room test).';
const LINK = 'Server-evaluated, but locked for everyone: needs an Apple or Google link, which the app cannot make yet. Tested locally (PGlite).';
const RUSH = 'rushed or skipped games (no XP, no count under the game\'s minimum length)';
const DUP = 'repeated or replayed reports (one ledger row per session)';
const LOCALSTATE = 'edited phone storage (the server counts, not the phone)';
const PER_DAY = 'Every verified game counts, with no daily limit (owner decision); the session checks decide what is a verified game.';

export const PROPOSED_ACHIEVEMENTS: ProposedAchievement[] = [
  // Common
  { id: 'first-game', name: 'First round', desc: 'Finish your first game.', rarity: 'common', condition: '1 verified game', accounts: false, tier: 'solo', guard: 'Once per account.', exploits: `${RUSH}; ${LOCALSTATE}`, risk: 'low', today: LOCAL, kind: 'one-time', existing: true, needs: 'sessions', done: (s) => s.games >= 1 },
  { id: 'games-10', name: 'Getting started', desc: 'Finish 10 games.', rarity: 'common', condition: '10 verified games', accounts: false, tier: 'solo', guard: PER_DAY, exploits: `${RUSH}; ${DUP}; ${LOCALSTATE}`, risk: 'low', today: LOCAL, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.games >= 10 },
  { id: 'tried-5', name: 'Explorer', desc: 'Finish 5 different games.', rarity: 'common', condition: 'verified games of 5 different games', accounts: false, tier: 'solo', guard: 'Each game counts once.', exploits: `${RUSH}; ${LOCALSTATE}`, risk: 'low', today: LOCAL, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.tried >= 5 },
  { id: 'night-3', name: 'Proper night', desc: 'Finish 3 games on one game day.', rarity: 'common', condition: '3 verified games on one game day (10:00–10:00 UTC)', accounts: false, tier: 'solo', guard: 'Sessions may not overlap: opening or joining a session ends the account\'s open one.', exploits: `overlapping sessions (one open seat per account); ${RUSH}`, risk: 'low', today: NEW, kind: 'one-time', needs: 'sessions', done: (s) => s.bestDay >= 3 },
  { id: 'categories-3', name: 'Variety', desc: 'Finish games from 3 categories.', rarity: 'common', condition: 'verified games in 3 of the 6 categories', accounts: false, tier: 'solo', guard: 'Category from the server\'s game list.', exploits: RUSH, risk: 'low', today: NEW, kind: 'cumulative', needs: 'sessions', done: (s) => s.categories >= 3 },
  { id: 'long-5', name: 'In for the long haul', desc: 'Finish 5 long games.', rarity: 'common', condition: '5 verified long games (Pub Quiz, 5000, President, 4er, Spellbound, Party) at full length', accounts: false, tier: 'solo', guard: 'Full length only (time factor 1).', exploits: `leaving a game open (counted only at full length, and the phone still reports the end); ${RUSH}`, risk: 'low', today: NEW, kind: 'cumulative', needs: 'sessions', done: (s) => s.longGames >= 5 },
  { id: 'room-first', name: 'Table for two', desc: 'Finish a room game with someone else.', rarity: 'common', condition: '1 verified room game with at least 1 other account (tier: room, basic)', accounts: true, tier: 'room', guard: 'Once per account; worth a Common only.', exploits: 'a second phone with a fresh account: possible, and accepted for a one-time Common; typed-in crew never counts', risk: 'medium', today: NEW_ROOM, kind: 'one-time', needs: 'room-ledger', done: (s) => s.roomGames >= 1 },
  { id: 'friend-game', name: 'With friends', desc: 'Finish a room game with a friend.', rarity: 'common', condition: '1 verified room game with an account that was on your friend list for at least 24 hours before the start', accounts: true, tier: 'room', guard: 'Friendship (accepted by both) older than 24 hours at the start.', exploits: 'befriending one\'s own second account: costs a second phone and a day; accepted for a Common', risk: 'medium', today: NEW_ROOM, kind: 'one-time', needs: 'room-ledger', done: (s) => s.friends >= 1 },
  { id: 'win-1', name: 'Winner', desc: 'Win a room game against at least two others.', rarity: 'common', condition: '1 verified room win against at least 2 other accounts; the winner named by more than half of the room\'s accounts', accounts: true, tier: 'room', guard: 'Majority of the whole lobby, counted on the server.', exploits: 'three phones with fresh accounts naming one winner: possible, one-time Common; the repeatable win XP bonus uses the stronger "established" tier', risk: 'medium', today: `${NEW_ROOM} Stricter than proposed: a win is settled only by a majority of established accounts.`, kind: 'one-time', needs: 'room-ledger', done: (s) => s.roomWins >= 1 },
  { id: 'solved-1', name: 'Solved it', desc: 'Solve a solitaire.', rarity: 'common', condition: 'solve Accordion or Beat the Deck in a verified session at least 2 minutes long', accounts: false, tier: 'solo', guard: '"Solved" is reported by the phone, so the reward stays a Common. A server-dealt deck with the moves sent back would make it checkable (new infrastructure).', exploits: 'a changed app reporting "solved": not detectable; limited by the session minimum and a single Common', risk: 'medium', today: `${NEW} "Solved" stays the phone\'s word.`, kind: 'one-time', secret: true, needs: 'sessions', // Simulation assumption: solved once within the first 20 games.
    done: (s) => s.games >= 20 },
  // Rare
  { id: 'games-50', name: 'Seasoned', desc: 'Finish 50 games.', rarity: 'rare', condition: '50 verified games', accounts: false, tier: 'solo', guard: PER_DAY, exploits: `back-to-back shortest games (at least 2 minutes each); ${RUSH}; ${DUP}`, risk: 'low', today: LOCAL, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.games >= 50 },
  { id: 'games-100', name: 'Hundred club', desc: 'Finish 100 games.', rarity: 'rare', condition: '100 verified games', accounts: false, tier: 'solo', guard: PER_DAY, exploits: `back-to-back shortest games (at least 2 minutes each); ${DUP}`, risk: 'low', today: LOCAL, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.games >= 100 },
  { id: 'tried-15', name: 'Globetrotter', desc: 'Finish 15 different games.', rarity: 'rare', condition: 'verified games of 15 different games', accounts: false, tier: 'solo', guard: 'Each game counts once, at its own minimum length.', exploits: RUSH, risk: 'low', today: LOCAL, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.tried >= 15 },
  { id: 'nights-10', name: 'Game night regular', desc: 'Play on 10 different game days.', rarity: 'rare', condition: 'verified games on 10 different game days', accounts: false, tier: 'solo', guard: 'Game days from the server clock; cannot be sped up.', exploits: 'changing the phone clock (the server clock is used)', risk: 'low', today: LOCAL, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.gameDays >= 10 },
  { id: 'weeks-4', name: 'Every week', desc: 'Play 3 games a week, 4 weeks in a row.', rarity: 'rare', condition: '4 calendar weeks (UTC) in a row with at least 3 verified games each', accounts: false, tier: 'solo', guard: 'Weekly, not daily: no pressure to play every day. Cannot be sped up.', exploits: 'phone clock (server clock is used)', risk: 'low', today: NEW, kind: 'cumulative', needs: 'sessions', done: (s) => s.weekStreak >= 4 },
  { id: 'categories-all', name: 'All-rounder', desc: 'Finish games from every category.', rarity: 'rare', condition: 'verified games in all 6 categories', accounts: false, tier: 'solo', guard: 'Category from the server\'s game list.', exploits: RUSH, risk: 'low', today: NEW, kind: 'cumulative', needs: 'sessions', done: (s) => s.categories >= 6 },
  { id: 'long-25', name: 'Marathon', desc: 'Finish 25 long games.', rarity: 'rare', condition: '25 verified long games at full length', accounts: false, tier: 'solo', guard: 'Full length only; at least 6 hours of real time.', exploits: 'leaving a long game open without playing (the end is still reported by the phone): a known limit of one-phone games', risk: 'medium', today: NEW, kind: 'cumulative', needs: 'sessions', done: (s) => s.longGames >= 25 },
  { id: 'wins-10', name: 'Champion', desc: 'Win 10 room games against at least two others.', rarity: 'rare', condition: '10 verified room wins, each against at least 2 other established accounts, named by the room\'s majority', accounts: true, tier: 'established', guard: 'At most 3 counted wins a game day against the same group of accounts.', exploits: 'friends taking turns to let one win (real people: accepted); alternate accounts (each needs 7 days and 5 verified games)', risk: 'medium', today: NEW_ROOM, kind: 'cumulative', needs: 'room-ledger', done: (s) => s.roomWins >= 10 },
  { id: 'crew-6', name: 'Big table', desc: 'Finish a room game with 6 players.', rarity: 'rare', condition: '1 verified room game with 6 distinct accounts (you included), the 5 others established', accounts: true, tier: 'established', guard: 'All six in the lobby before the start; all six report a completed finish.', exploits: 'typed-in crew (never counts); one account in two seats (counts once); five alternate accounts (5 phones, each 7 days and 5 games)', risk: 'medium', today: NEW_ROOM, kind: 'one-time', needs: 'room-ledger', done: (s) => s.maxCrew >= 6 },
  { id: 'friends-5', name: 'The crew', desc: 'Play room games with 5 different friends.', rarity: 'rare', condition: 'verified room games with 5 different established accounts from your friend list, each friendship older than 7 days at the game\'s start', accounts: true, tier: 'established', guard: 'Friendships older than 7 days at the start.', exploits: 'befriending one\'s own alternate accounts: 5 phones, each established, plus a week', risk: 'medium', today: NEW_ROOM, kind: 'cumulative', needs: 'room-ledger', done: (s) => s.friends >= 5 },
  // Legendary
  { id: 'tried-all', name: 'Completionist', desc: 'Finish every game in prost.', rarity: 'legendary', condition: 'a verified full-length game of every game that has been in the app for at least 30 days', accounts: false, tier: 'solo', guard: 'Full length only.', exploits: `leaving games open (full length still needs a normal end); ${RUSH}`, risk: 'low', today: LOCAL, kind: 'cumulative', existing: true, needs: 'sessions', done: (s) => s.tried >= 27 },
  { id: 'games-250', name: 'Lifer', desc: 'Finish 250 games.', rarity: 'legendary', condition: '250 verified games', accounts: false, tier: 'solo', guard: `${PER_DAY} At least 17 game days.`, exploits: 'back-to-back shortest games: slowed to 17 game days at least, and XP stays under the daily cap and weekly limit', risk: 'low', today: NEW, kind: 'cumulative', needs: 'sessions', done: (s) => s.games >= 250 },
  { id: 'games-500', name: 'Regular', desc: 'Finish 500 games.', rarity: 'legendary', condition: '500 verified games', accounts: false, tier: 'solo', guard: PER_DAY, exploits: 'back-to-back shortest games: at least 2 minutes each, so about 17 hours of play', risk: 'low', today: `${NEW} 500 XP and the title Regular Player (owner decision).`, kind: 'cumulative', needs: 'sessions', done: (s) => s.games >= 500 },
  { id: 'games-1000', name: 'Veteran', desc: 'Finish 1,000 games.', rarity: 'legendary', condition: '1,000 verified games', accounts: false, tier: 'solo', guard: PER_DAY, exploits: 'back-to-back shortest games: at least 2 minutes each, so about 34 hours of play', risk: 'low', today: `${NEW} 500 XP and the title Veteran (owner decision).`, kind: 'cumulative', needs: 'sessions', done: (s) => s.games >= 1000 },
  { id: 'games-10000', name: 'Ten thousand', desc: 'Finish 10,000 games.', rarity: 'legendary', condition: '10,000 verified games', accounts: false, tier: 'solo', guard: PER_DAY, exploits: 'back-to-back shortest games: at least 2 minutes each, so about 340 hours of play', risk: 'low', today: `${NEW} 500 XP, the title Living legend and the Diamond app icon (owner decision).`, kind: 'cumulative', needs: 'sessions', done: (s) => s.games >= 10000 },
  { id: 'weeks-12', name: 'Twelve weeks', desc: 'Play 3 games a week, 12 weeks in a row.', rarity: 'legendary', condition: '12 calendar weeks in a row with at least 3 verified games each (longer than one season)', accounts: false, tier: 'solo', guard: 'Cannot be done inside one season or sped up.', exploits: 'none beyond three short verified games a week', risk: 'low', today: NEW, kind: 'cumulative', needs: 'sessions', done: (s) => s.weekStreak >= 12 },
  { id: 'big-crew', name: 'Full house', desc: 'Finish a room game with 8 players.', rarity: 'legendary', condition: '1 verified room game with 8 distinct accounts (you included), the 7 others strong (14 days, 10 games on 3 game days)', accounts: true, tier: 'strong', guard: 'All eight in the lobby before the start and reporting a completed finish at full length; unlocking account linked to Apple or Google.', exploits: 'typed-in crew (the old local version counted it; the server never does); 7 alternate accounts (7 phones, each 14 days and 10 games on 3 days)', risk: 'medium', today: LINK, kind: 'one-time', existing: true, needs: 'room-ledger', done: (s) => s.maxCrew >= 8 },
  { id: 'wins-50', name: 'Hall of fame', desc: 'Win 50 room games against at least two others.', rarity: 'legendary', condition: '50 verified room wins against strong accounts, at most 3 a game day against the same group, against at least 8 different opponents, no group giving more than 10', accounts: true, tier: 'strong', guard: 'Spread over opponents and days; unlocking account linked to Apple or Google.', exploits: 'a small ring of accounts trading wins: capped per group and per day, needs 8 different strong opponents', risk: 'medium', today: LINK, kind: 'cumulative', needs: 'room-ledger', done: (s) => s.roomWins >= 50 },
  { id: 'people-25', name: 'Social butterfly', desc: 'Play room games with 25 different people.', rarity: 'legendary', condition: 'verified room games with 25 different strong accounts, at most 8 new ones counted a game day', accounts: true, tier: 'strong', guard: 'Strong accounts only; at most 8 new people a game day; unlocking account linked to Apple or Google.', exploits: 'a farm of 25 accounts: each needs 14 days and 10 games on 3 days: the highest-effort attack in the catalog; anonymous sign-ups are the weak point (see the registration decision)', risk: 'high', today: LINK, kind: 'cumulative', needs: 'room-ledger', done: (s) => s.people >= 25 },
  // Account
  { id: 'verified-account', name: 'All Set!', desc: 'Sign in with Apple or Google, or confirm your email address.', rarity: 'common', condition: 'a permanent account signed in with Apple or Google, or with a confirmed email address (any provider)', accounts: false, tier: 'solo', guard: 'The server reads the account itself; once per account; Dice Coins go to permanent accounts only, so a merge cannot pay twice.', exploits: 'one reward per new verified account: each needs its own email address or Apple or Google account', risk: 'low', today: `${NEW} Pays 100 Dice Coins, no XP, title Verified (owner decision).`, kind: 'one-time', needs: 'sessions', noXp: true, done: () => true },
];

/** XP of every proposed achievement unlocked with these stats, in this model. */
export const achievementXp = (m: Model) => (s: PlayStats) =>
  PROPOSED_ACHIEVEMENTS.filter((a) => !a.noXp && a.done(s)).reduce((sum, a) => sum + m.achievementXp[a.rarity], 0);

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
  /** Different game days with a verified game before this session. */
  gameDays?: number;
}

export const MIN_ACCOUNT_AGE_MS = TIERS.established.minAgeDays * 86_400_000;

/**
 * Distinct accounts that really took part in a finished session, for a tier (TIERS): signed in,
 * known to the server, old enough and with enough earlier verified games for the tier, in the lobby
 * before the start and reporting the finish. One account counts once, however many seats it holds.
 * A session that ended below the game's minimum counts nobody. (The "linked" rule of the strong tier
 * is about the unlocking account, checked by the caller.)
 */
export function verifiedParticipants(
  session: { startedAt: number; finishedAt: number; floorMinutes: number },
  seats: SeatReport[],
  accounts: ReadonlyMap<string, AccountInfo>,
  tier: Tier = 'established',
): string[] {
  if (session.finishedAt - session.startedAt < session.floorMinutes * 60_000) return [];
  const t = TIERS[tier];
  const ok = new Set<string>();
  for (const seat of seats) {
    if (!seat.account) continue;
    const info = accounts.get(seat.account);
    if (!info) continue;
    if (session.startedAt - info.createdAt < t.minAgeDays * 86_400_000 || info.verifiedGames < t.minPriorGames || (info.gameDays ?? 0) < t.minGameDays) continue;
    if (seat.joinedAt > session.startedAt) continue;
    if (seat.finishedAt === undefined || seat.finishedAt < session.finishedAt) continue;
    ok.add(seat.account);
  }
  return [...ok];
}
