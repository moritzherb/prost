/*
 * Three Season Pass XP economies (docs/SEASON_ECONOMY_PROPOSAL.md). Model A is approved and is what
 * supabase/migrations/20261210000000_verified_sessions.sql seeds as a season's default rules; B and
 * C stay for comparison. Nothing in the app imports this file: the server computes XP. The numbers
 * here exist so the proposal's tables and simulations are computed and tested, not typed by hand,
 * and supabase/tests/verifiedSessions.test.ts checks the server's seeds against them.
 */

export type Rarity = 'common' | 'rare' | 'legendary';
export type Length = 'short' | 'medium' | 'long' | 'session';

/**
 * How a game ends and how long it takes. `floor`: below this many minutes (server-measured) a game
 * earns nothing (skipped or rushed). `full`: from here on it earns its full XP; in between it earns
 * 50–100 %. Playing longer than `full` earns nothing extra (no XP for leaving a game open).
 */
export interface GameProfile {
  id: string;
  length: Length;
  floor: number;
  full: number;
  /**
   * room: a room game with a winner, where each phone is one player (the win bonus can be checked);
   * solved: a solitaire that can be solved; none: no winner that maps to an account (one-phone games,
   * where the phone is passed around, and games without a winner).
   */
  win: 'room' | 'solved' | 'none';
  /** What a normal end is (beyond the time), checked from the game's own end event. */
  end: string;
  /** The registry has no `minutes` for it: the length is our estimate. */
  estimated?: boolean;
}

/** Taken out of the app in December 2026, but still in the server's catalog. */
export const RETIRED = ['sevens-out', 'titanic', 'twenty-words'];

/** Every game in the registry and the retired ones (a test checks the list is complete). */
export const GAME_PROFILES: GameProfile[] = [
  { id: 'accordion', length: 'short', floor: 2, full: 5, win: 'solved', end: 'no move left, or one pile' },
  { id: 'beat-the-deck', length: 'short', floor: 2, full: 5, win: 'solved', end: 'deck played out, or every place closed' },
  { id: 'number-flip', length: 'short', floor: 2, full: 5, win: 'none', end: 'every player had a turn in the last round' },
  { id: 'speed', length: 'short', floor: 2, full: 4, win: 'room', end: 'one player has no cards left' },
  { id: 'horse-race', length: 'short', floor: 2, full: 5, win: 'none', end: 'a horse crossed the line', estimated: true },
  // New games (not in the server's catalog yet, see docs/NEW_GAMES.md): the same numbers as a game of their kind.
  { id: 'spin-bottle', length: 'short', floor: 2, full: 5, win: 'none', end: 'spun a while (it never ends by itself)', estimated: true },
  { id: 'dice-roulette', length: 'short', floor: 2, full: 5, win: 'none', end: 'rolled a while (it never ends by itself)', estimated: true },
  { id: 'titanic', length: 'short', floor: 2, full: 5, win: 'none', end: 'the shot glass sank', estimated: true },
  { id: 'ready-steady-go', length: 'short', floor: 2, full: 5, win: 'none', end: 'rolled a while (no winner: the group ends it)', estimated: true },
  { id: 'luck-of-the-irish', length: 'short', floor: 2, full: 5, win: 'none', end: 'flipped a while (no winner: the group ends it)', estimated: true },
  { id: 'sevens-out', length: 'medium', floor: 4, full: 10, win: 'none', end: 'a player banked 500 points' },
  { id: 'double-trouble', length: 'medium', floor: 5, full: 12, win: 'none', end: 'all 36 squares have a rule' },
  { id: 'war', length: 'medium', floor: 4, full: 10, win: 'none', end: 'one player holds every card, or can’t lay down a war' },
  { id: 'pairs', length: 'medium', floor: 3, full: 8, win: 'none', end: 'the board is cleared' },
  { id: 'twenty-words', length: 'medium', floor: 3, full: 8, win: 'none', end: 'both rounds were played' },
  { id: 'reverse-charades', length: 'medium', floor: 5, full: 12, win: 'none', end: 'a team reached 11 points, or the words ran out' },
  { id: 'who-am-i', length: 'medium', floor: 5, full: 12, win: 'none', end: 'everyone knew who they were, or the host showed the names', estimated: true },
  { id: 'pizza-box', length: 'medium', floor: 5, full: 12, win: 'none', end: 'the box is full of circles' },
  { id: 'kings-corner', length: 'medium', floor: 5, full: 12, win: 'room', end: 'one player emptied their hand' },
  { id: 'elevens', length: 'medium', floor: 4, full: 10, win: 'room', end: 'the deck ran out and the last hands were played' },
  { id: 'twenty-one', length: 'medium', floor: 5, full: 12, win: 'room', end: 'a player reached five round wins' },
  { id: 'gin', length: 'medium', floor: 4, full: 10, win: 'room', end: 'a player called Gin' },
  { id: 'six-stack', length: 'short', floor: 2, full: 5, win: 'room', end: 'one player finished all six piles', estimated: true },
  { id: 'spoons', length: 'medium', floor: 5, full: 12, win: 'room', end: 'a player spelled SPOONS, or one player is left', estimated: true },
  { id: 'kemps', length: 'medium', floor: 5, full: 12, win: 'room', end: 'a team reached four points', estimated: true },
  { id: 'rat-screw', length: 'medium', floor: 4, full: 10, win: 'room', end: 'one player holds every card' },
  { id: 'mega-ttt', length: 'medium', floor: 3, full: 8, win: 'none', end: 'a board is won or drawn' },
  { id: 'geo-bee', length: 'medium', floor: 3, full: 8, win: 'none', end: 'the last round was revealed, or the game was ended', estimated: true },
  { id: 'maexchen', length: 'medium', floor: 4, full: 10, win: 'none', end: 'one player left' },
  { id: 'schweinerei', length: 'medium', floor: 5, full: 12, win: 'none', end: 'a player reached the target' },
  { id: 'trash', length: 'medium', floor: 5, full: 12, win: 'room', end: 'a player filled their row' },
  { id: 'palace', length: 'medium', floor: 5, full: 12, win: 'room', end: 'one player still holds cards' },
  { id: 'hose-runter', length: 'medium', floor: 5, full: 12, win: 'room', end: 'one player left with lives' },
  { id: 'color-clash', length: 'medium', floor: 5, full: 12, win: 'room', end: 'a player played their last card' },
  { id: 'arschloch', length: 'medium', floor: 5, full: 12, win: 'room', end: 'the round ranked everyone' },
  { id: 'bus-driver', length: 'medium', floor: 4, full: 10, win: 'none', end: 'the bus reached the end of the road', estimated: true },
  { id: 'kings-cup', length: 'medium', floor: 5, full: 12, win: 'none', end: 'the last King was drawn', estimated: true },
  { id: 'klatschen', length: 'medium', floor: 4, full: 10, win: 'none', end: 'the deck was played out', estimated: true },
  { id: 'fuck-the-dealer', length: 'medium', floor: 5, full: 12, win: 'none', end: 'the deck was played out', estimated: true },
  { id: 'princess-treatment', length: 'session', floor: 5, full: 15, win: 'none', end: 'no end: at least 15 cards read' },
  { id: 'who-drinks', length: 'session', floor: 5, full: 15, win: 'none', end: 'no end: at least 15 cards read' },
  { id: 'ten-but', length: 'session', floor: 5, full: 15, win: 'none', end: 'no end: at least 15 cards read' },
  { id: 'pub-quiz', length: 'long', floor: 8, full: 15, win: 'room', end: 'the last question was scored' },
  { id: 'quiz-board', length: 'long', floor: 8, full: 15, win: 'room', end: 'the last clue was played, or the quizmaster ended it' },
  { id: 'cross-out', length: 'medium', floor: 3, full: 8, win: 'room', end: 'someone crossed out their whole grid, or the board ran out', estimated: true },
  { id: 'five-thousand', length: 'long', floor: 8, full: 20, win: 'room', end: 'a player reached the target' },
  { id: 'president', length: 'long', floor: 8, full: 20, win: 'room', end: 'the last round ranked everyone' },
  { id: 'low-tide', length: 'long', floor: 8, full: 20, win: 'room', end: 'someone reached 100 points and the fewest points won', estimated: true },
  { id: 'vierer', length: 'long', floor: 10, full: 25, win: 'room', end: 'every round of the sequence was played' },
  { id: 'spellbound', length: 'long', floor: 10, full: 25, win: 'room', end: 'the last hand was scored' },
  { id: 'party', length: 'long', floor: 10, full: 25, win: 'none', end: 'a pawn reached the finish', estimated: true },
];

export interface Model {
  id: 'A' | 'B' | 'C';
  name: string;
  levels: number;
  /** XP from level k−1 to level k: first + step × (k − 1), so every level needs more than the one before. */
  curve: { first: number; step: number };
  /** Full XP of a normally finished game, by length. */
  base: Record<Length, number>;
  /** Share of the game's XP added for a verified room win. */
  winBonus: number;
  /** Solved solitaire: share added. */
  solvedBonus: number;
  /** The week's first games earn more (helps people who play rarely). */
  catchUp?: { games: number; factor: number };
  /** From the nth finish of the same game on one game day, a game earns this share. */
  repeat: { from: number; factor: number };
  /** Gameplay XP per game day (server-enforced). */
  dailyCap: number;
  /**
   * Season XP per season week, games and achievements together (server-enforced). This is what
   * paces the season: nobody can be more than `weeklyLimit` × weeks into it, however much they play.
   */
  weeklyLimit: number;
  /** Achievement XP released into the season per season week, inside the weekly limit; the rest waits in the bank. */
  achievementWeekly: number;
  achievementXp: Record<Rarity, number>;
  /** Level → rarity of that level's reward, per track. */
  free: Record<number, Rarity>;
  premium: Record<number, Rarity>;
}

const track = (levels: number[], legendary: number[], rare: number[]): Record<number, Rarity> =>
  Object.fromEntries(levels.map((l) => [l, legendary.includes(l) ? 'legendary' : rare.includes(l) ? 'rare' : 'common']));
const every = (n: number, to: number) => Array.from({ length: Math.floor(to / n) }, (_, i) => (i + 1) * n);

export const MODELS: Model[] = [
  {
    id: 'A',
    name: 'Balanced',
    levels: 40,
    curve: { first: 120, step: 6 },
    base: { short: 60, medium: 100, long: 150, session: 80 },
    winBonus: 0.25,
    solvedBonus: 0.25,
    repeat: { from: 7, factor: 0.5 },
    dailyCap: 1000,
    weeklyLimit: 1800,
    achievementWeekly: 600,
    achievementXp: { common: 75, rare: 200, legendary: 500 },
    free: track(every(4, 40), [40], [16, 24]),
    premium: track([...every(2, 40), 5, 15, 25, 35].sort((a, b) => a - b), [10, 20, 30, 35, 40], [5, 8, 15, 16, 25, 28, 32, 36]),
  },
  {
    id: 'B',
    name: 'Casual-friendly',
    levels: 30,
    curve: { first: 150, step: 8 },
    base: { short: 70, medium: 100, long: 130, session: 90 },
    winBonus: 0.15,
    solvedBonus: 0.15,
    catchUp: { games: 4, factor: 1.5 },
    repeat: { from: 7, factor: 0.5 },
    dailyCap: 700,
    weeklyLimit: 1550,
    achievementWeekly: 400,
    achievementXp: { common: 75, rare: 200, legendary: 500 },
    free: track(every(3, 30), [30], [12, 21]),
    premium: track([...every(2, 30), 5, 15, 25].sort((a, b) => a - b), [10, 20, 25, 30], [5, 8, 14, 15, 22, 26]),
  },
  {
    id: 'C',
    name: 'Challenging',
    levels: 50,
    curve: { first: 140, step: 8 },
    base: { short: 50, medium: 100, long: 170, session: 70 },
    winBonus: 0.3,
    solvedBonus: 0.3,
    repeat: { from: 6, factor: 0.5 },
    dailyCap: 1200,
    weeklyLimit: 2600,
    achievementWeekly: 700,
    achievementXp: { common: 100, rare: 250, legendary: 650 },
    free: track(every(5, 50), [50], [20, 35]),
    premium: track([...every(2, 50), 15, 25, 35, 45].sort((a, b) => a - b), [10, 20, 30, 40, 45, 50], [6, 15, 16, 24, 25, 28, 35, 36, 44]),
  },
];

export const model = (id: Model['id']) => MODELS.find((m) => m.id === id)!;

/* ---------------- Levels ---------------- */

export interface LevelRow {
  level: number;
  /** XP from the level before to this one. */
  need: number;
  /** XP from the season's start to this level. */
  cumulative: number;
  /** How much more this level needs than the one before (0 for level 1). */
  increase: number;
}

export function levelTable(m: Model): LevelRow[] {
  let cumulative = 0;
  return Array.from({ length: m.levels }, (_, i) => {
    const need = m.curve.first + m.curve.step * i;
    cumulative += need;
    return { level: i + 1, need, cumulative, increase: i ? m.curve.step : 0 };
  });
}

export const seasonTotal = (m: Model) => levelTable(m).at(-1)!.cumulative;

/** The level reached with this much XP (0: none yet). */
export const levelAt = (m: Model, xp: number) => levelTable(m).filter((r) => r.cumulative <= xp).length;

/* ---------------- One game's XP ---------------- */

export interface Finish {
  /** Server-measured minutes between the session's start and its finish (the phone's clock is never used). */
  minutes: number;
  /** Ended the normal way (see GameProfile.end), not left or skipped. */
  completed: boolean;
  /** Room games: the winner by the matching reports of the verified players. Solitaires: solved. */
  won?: boolean;
  /** Room games: other verified accounts that joined and finished the same session. */
  verifiedOthers?: number;
  /** This is the nth finish of this game on this game day (1 = the first). */
  nthToday?: number;
  /** This is the nth game this week (1 = the first). */
  nthThisWeek?: number;
}

export interface GameXp {
  xp: number;
  base: number;
  /** 0 (rushed or skipped) to 1 (full length). */
  time: number;
  bonus: number;
  /** Repeat and catch-up factors together. */
  factor: number;
}

export function timeFactor(p: GameProfile, minutes: number) {
  if (minutes < p.floor) return 0;
  if (minutes >= p.full) return 1;
  return 0.5 + (0.5 * (minutes - p.floor)) / (p.full - p.floor);
}

export function gameXp(m: Model, p: GameProfile, f: Finish): GameXp {
  const base = m.base[p.length];
  const time = f.completed ? timeFactor(p, f.minutes) : 0;
  if (!time) return { xp: 0, base, time: 0, bonus: 0, factor: 0 };
  // A win counts only against at least two other verified accounts (no bonus for beating yourself).
  const roomWin = p.win === 'room' && f.won === true && (f.verifiedOthers ?? 0) >= 2;
  const solved = p.win === 'solved' && f.won === true;
  const bonus = roomWin ? m.winBonus : solved ? m.solvedBonus : 0;
  let factor = (f.nthToday ?? 1) >= m.repeat.from ? m.repeat.factor : 1;
  if (m.catchUp && (f.nthThisWeek ?? Infinity) <= m.catchUp.games) factor *= m.catchUp.factor;
  return { xp: Math.round(base * time * (1 + bonus) * factor), base, time, bonus, factor };
}

/** Adds a game day's game XP under the cap: what actually counts. */
export const underCap = (m: Model, earnedToday: number, xp: number) => Math.max(0, Math.min(xp, m.dailyCap - earnedToday));

/* ---------------- Game day ---------------- */

/**
 * The daily cap resets at 10:00 UTC: one fixed instant for everyone, from the server's clock, so it
 * moves with no time zone or daylight-saving change, and a game night (evening to early morning in
 * Europe) is never split in two.
 */
export const GAME_DAY_RESET_UTC_HOUR = 10;
export const gameDay = (ms: number) => Math.floor((ms - GAME_DAY_RESET_UTC_HOUR * 3_600_000) / 86_400_000);

/**
 * Season weeks count from the player's first verified game day of the season (a game-day reset,
 * 10:00 UTC), as the server does (private.season_progress). 0 is the player's first week.
 */
export const seasonWeek = (ms: number, firstGameDayMs: number) => Math.floor((ms - firstGameDayMs) / (7 * 86_400_000));
/** Every season lasts exactly 8 weeks (56 days), however soon a player reaches the last level. */
export const SEASON_WEEKS = 8;

/* ---------------- Eight-week simulations ---------------- */

/**
 * The assumed mix of a game night, used for every simulation (an assumption, not measured data):
 * a quarter short games, half medium, a quarter long; 35 % of games in a room, 70 % of those with a
 * winner, won one time in four (four players); every game played to its full length.
 */
export const MIX = { short: 0.25, medium: 0.5, long: 0.25, room: 0.35, roomWithWinner: 0.7, winRate: 0.25 } as const;

/** Expected XP of one normal game (before the cap, without catch-up). */
export function expectedGameXp(m: Model) {
  const base = MIX.short * m.base.short + MIX.medium * m.base.medium + MIX.long * m.base.long;
  return base * (1 + MIX.room * MIX.roomWithWinner * MIX.winRate * m.winBonus);
}

export interface Player {
  id: string;
  label: string;
  gamesPerWeek: number;
  /** Game nights a week; the games are spread evenly over them. */
  nights: number;
  /** Largest room of verified accounts, and different verified accounts met by the end of the season. */
  crew: number;
  people: number;
}

export const PLAYERS: Player[] = [
  { id: 'p5', label: '5 games a week', gamesPerWeek: 5, nights: 1, crew: 4, people: 3 },
  { id: 'p10', label: '10 games a week', gamesPerWeek: 10, nights: 2, crew: 5, people: 6 },
  { id: 'p20', label: '20 games a week', gamesPerWeek: 20, nights: 3, crew: 6, people: 10 },
  { id: 'p40', label: '40 games a week', gamesPerWeek: 40, nights: 4, crew: 8, people: 16 },
];

/** What the achievements look at, after some weeks of play (see achievementsProposal.ts). */
export interface PlayStats {
  games: number;
  gameDays: number;
  /** Weeks in a row with at least 3 verified games. */
  weekStreak: number;
  roomGames: number;
  roomWins: number;
  longGames: number;
  /** Different games finished (assumed curve: new games get rarer the more you play). */
  tried: number;
  categories: number;
  maxCrew: number;
  people: number;
  /** Games on the best single game day. */
  bestDay: number;
  /** Different friends (in the friend list) played a verified room game with. */
  friends: number;
}

export function statsAfter(p: Player, weeks: number): PlayStats {
  const games = p.gamesPerWeek * weeks;
  const tried = Math.min(27, Math.round(27 * (1 - Math.exp(-games / 30))));
  const roomGames = Math.round(games * MIX.room);
  return {
    games,
    gameDays: p.nights * weeks,
    weekStreak: p.gamesPerWeek >= 3 ? weeks : 0,
    roomGames,
    roomWins: Math.floor(roomGames * MIX.roomWithWinner * MIX.winRate),
    longGames: Math.round(games * MIX.long),
    tried,
    categories: Math.min(6, Math.ceil(tried / 3)),
    maxCrew: weeks ? p.crew : 0,
    people: Math.round((p.people * weeks) / 8),
    bestDay: Math.ceil(p.gamesPerWeek / p.nights),
    friends: Math.min(Math.round((p.people * weeks) / 8), Math.round(p.people / 2)),
  };
}

export interface WeekRow {
  week: number;
  gameXp: number;
  achievementXp: number;
  total: number;
  level: number;
}

export interface Simulation {
  player: Player;
  withAchievements: boolean;
  weeks: WeekRow[];
  /** The week the last level is reached (null: not within 8 weeks). */
  completedWeek: number | null;
  /** Share of the season's total reached after 8 weeks (can exceed 1). */
  share: number;
  /** Achievement XP still in the bank at the season's end (carried into the next season). */
  bank: number;
  /** Weeks in which the weekly limit stopped some XP. */
  limitedWeeks: number;
}

/**
 * Week by week: the achievements unlocked by the week's end put their XP in the bank, which releases
 * up to the weekly achievement amount first; each game night's game XP (with catch-up) under the
 * daily cap then fills the rest of the weekly limit. The server computes it the same way, when
 * reading (supabase/migrations/20261210000000_verified_sessions.sql).
 * `unlocked(stats)` returns the XP of every achievement unlocked by those stats.
 */
export function simulate(m: Model, p: Player, unlocked: ((s: PlayStats) => number) | null): Simulation {
  const perNight = p.gamesPerWeek / p.nights;
  const g = expectedGameXp(m);
  let gameTotal = 0;
  let achievementTotal = 0;
  let bank = 0;
  let banked = 0;
  let limitedWeeks = 0;
  const weeks: WeekRow[] = [];
  let completedWeek: number | null = null;
  for (let week = 1; week <= SEASON_WEEKS; week++) {
    let games = 0;
    for (let night = 0; night < p.nights; night++) {
      // Genuine players change games during a night, so the repeat rule never applies here.
      let tonight = perNight * g;
      if (m.catchUp) tonight += Math.max(0, Math.min(perNight, m.catchUp.games - night * perNight)) * g * (m.catchUp.factor - 1);
      games += Math.min(tonight, m.dailyCap);
    }
    let out = 0;
    if (unlocked) {
      const earned = unlocked(statsAfter(p, week));
      bank += earned - banked;
      banked = earned;
      // Achievement XP goes first, so an unlock always shows; games fill the rest of the limit.
      out = Math.min(bank, m.achievementWeekly);
      bank -= out;
    }
    const counted = Math.min(games, m.weeklyLimit - out);
    if (counted < games) limitedWeeks++;
    gameTotal += counted;
    achievementTotal += out;
    const total = Math.round(gameTotal + achievementTotal);
    const level = levelAt(m, total);
    if (completedWeek === null && level === m.levels) completedWeek = week;
    weeks.push({ week, gameXp: Math.round(gameTotal), achievementXp: Math.round(achievementTotal), total, level });
  }
  return { player: p, withAchievements: !!unlocked, weeks, completedWeek, share: weeks.at(-1)!.total / seasonTotal(m), bank: Math.round(bank), limitedWeeks };
}

export interface Fastest {
  /** Game days needed from the start day (null: not possible before the season ends). */
  days: number | null;
  /** The season week it is done in (1–8). */
  week: number | null;
  startDay: number;
}

/**
 * Someone playing as much as the rules allow, every single day from `startDay` (0 = the season's
 * first day): the daily cap of game XP each day, and (worst case) an unlimited achievement bank that
 * releases the full weekly amount. Only the weekly limit and the daily cap stop them. Their season
 * weeks start on their own first game day (`startDay`), as on the server, so a late start in a
 * calendar week gains nothing.
 */
export function fastestFrom(m: Model, startDay: number, achievements = true): Fastest {
  const total = seasonTotal(m);
  let sum = 0;
  let used = 0;
  let released = 0;
  for (let day = startDay; day < SEASON_WEEKS * 7; day++) {
    if ((day - startDay) % 7 === 0) {
      used = 0;
      released = 0;
    }
    const ach = achievements ? Math.min(m.achievementWeekly - released, m.weeklyLimit - used) : 0;
    used += ach;
    released += ach;
    const game = Math.min(m.dailyCap, m.weeklyLimit - used);
    used += game;
    sum += game + ach;
    if (sum >= total) return { days: day - startDay + 1, week: Math.floor((day - startDay) / 7) + 1, startDay };
  }
  return { days: null, week: null, startDay };
}

/**
 * The theoretical minimum completion time over every possible start day: the shortest run of days
 * anyone can reach the last level in. Not the season's length, which is always SEASON_WEEKS weeks.
 */
export function fastest(m: Model, achievements = true): Fastest {
  const runs = Array.from({ length: SEASON_WEEKS * 7 }, (_, d) => fastestFrom(m, d, achievements)).filter((f) => f.days !== null);
  return runs.reduce((best, f) => (f.days! < best.days! ? f : best), runs[0] ?? { days: null, week: null, startDay: 0 });
}

/**
 * The most season XP anyone can earn in `days` consecutive days (maximal play each day), over every
 * window and every position of the window inside the player's season weeks (a week boundary on any
 * day of the window, as a player's own weeks allow).
 */
export function mostIn(m: Model, days: number): number {
  let best = 0;
  for (let start = 0; start + days <= SEASON_WEEKS * 7; start++) {
    let sum = 0;
    let used = 0;
    let released = 0;
    for (let day = start; day < start + days; day++) {
      // A run starting mid-week finds that week untouched: the maximal case.
      if (day === start || day % 7 === 0) [used, released] = [0, 0];
      const ach = Math.min(m.achievementWeekly - released, m.weeklyLimit - used);
      used += ach;
      released += ach;
      const game = Math.min(m.dailyCap, m.weeklyLimit - used);
      used += game;
      sum += game + ach;
    }
    best = Math.max(best, sum);
  }
  return best;
}

/** The most season XP one game day can add (games at the daily cap plus a week's achievement release). */
export const maxDay = (m: Model) => Math.min(m.weeklyLimit, m.dailyCap + m.achievementWeekly);

/** Someone farming the shortest game: what reaching the daily cap costs in real time. */
export function farmer(m: Model) {
  const speed = GAME_PROFILES.find((g) => g.id === 'speed')!;
  const perGame = gameXp(m, speed, { minutes: speed.full, completed: true, nthToday: 1 }).xp;
  // Repeats of one game earn less: alternate the short games instead (best case for the farmer).
  const gamesPerDay = Math.ceil(m.dailyCap / perGame);
  return { perGame, gamesPerDay, minutesPerDay: gamesPerDay * speed.full, fastest: fastest(m), fastestGamesOnly: fastest(m, false) };
}
