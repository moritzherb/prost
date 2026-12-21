import { tx } from '../i18n';
import type { GlyphName } from '../lib/glyphs';
import { cloudFail, signedIn } from '../net/cloud';

/*
 * Achievements (spec §8, free for everyone). The server decides them (achievements_mine,
 * supabase/migrations/20261210000000_verified_sessions.sql) from verified game sessions only: never
 * from this phone's stats, crew list or storage, so nothing here can unlock one. This file only
 * names them and shows the server's progress. Nothing is about drinking.
 */

/** The server's counters (private.evaluate_achievements). */
export type Stats = Partial<Record<'games' | 'days' | 'best_day' | 'tried' | 'categories' | 'all_categories' | 'long' | 'weeks' | 'wins' | 'wins_counted' | 'crew' | 'friends' | 'wins_strong' | 'opponents' | 'people' | 'full_tried' | 'full_needed', number>>;

/** What an achievement pays: XP, Dice Coins, both or nothing (the server's catalog). */
export interface Reward {
  xp: number | null;
  coins: number | null;
}

export interface ServerAchievements {
  unlocked: ReadonlySet<string>;
  /** Linked to Sign in with Apple or Google (needed for the three strong ones). */
  linked: boolean;
  /** Apple, Google or a confirmed email address, on a permanent account. */
  verified: boolean;
  rewards: ReadonlyMap<string, Reward>;
  stats: Stats;
}

interface Def {
  id: string;
  name: string;
  desc: string;
  /** Worn in My Profile once unlocked. */
  title: string;
  glyph: GlyphName;
  /** Where the player is now (server counters), and where it unlocks. */
  goal: (s: Stats, games: number, server: ServerAchievements | null) => { now: number; target: number };
  /** Needs an account linked to Apple or Google (strong verification). */
  linked?: true;
}

const n = (s: Stats, k: keyof Stats, target: number) => ({ now: s[k] ?? 0, target });

export const ACHIEVEMENTS = [
  // The nine from before keep their ids.
  { id: 'first-game', name: tx('First round'), desc: tx('Finish your first game.'), title: tx('Rookie'), glyph: 'flag', goal: (s) => n(s, 'games', 1) },
  { id: 'games-10', name: tx('Getting started'), desc: tx('Finish 10 games.'), title: tx('Regular'), glyph: 'check', goal: (s) => n(s, 'games', 10) },
  { id: 'games-50', name: tx('Seasoned'), desc: tx('Finish 50 games.'), title: tx('Veteran'), glyph: 'medal', goal: (s) => n(s, 'games', 50) },
  { id: 'games-100', name: tx('Hundred club'), desc: tx('Finish 100 games.'), title: tx('Legend'), glyph: 'trophy', goal: (s) => n(s, 'games', 100) },
  { id: 'tried-5', name: tx('Explorer'), desc: tx('Finish 5 different games.'), title: tx('Explorer'), glyph: 'map', goal: (s) => n(s, 'tried', 5) },
  { id: 'tried-15', name: tx('Globetrotter'), desc: tx('Finish 15 different games.'), title: tx('Globetrotter'), glyph: 'rocket', goal: (s) => n(s, 'tried', 15) },
  { id: 'tried-all', name: tx('Completionist'), desc: tx('Finish every game in prost at its full length.'), title: tx('Completionist'), glyph: 'crown', goal: (s, games) => n(s, 'full_tried', s.full_needed || games) },
  { id: 'big-crew', name: tx('Full house'), desc: tx('Finish a room game with 8 players, each on their own phone.'), title: tx('Host'), glyph: 'people', goal: (s) => n(s, 'crew', 8), linked: true },
  { id: 'nights-10', name: tx('Game night regular'), desc: tx('Play on 10 different nights.'), title: tx('Party starter'), glyph: 'calendar', goal: (s) => n(s, 'days', 10) },
  // Common
  { id: 'night-3', name: tx('Proper night'), desc: tx('Finish 3 games on one night.'), title: tx('Night owl'), glyph: 'clock', goal: (s) => n(s, 'best_day', 3) },
  { id: 'categories-3', name: tx('Variety'), desc: tx('Finish games from 3 categories.'), title: tx('Mixer'), glyph: 'category', goal: (s) => n(s, 'categories', 3) },
  { id: 'long-5', name: tx('In for the long haul'), desc: tx('Finish 5 long games at their full length.'), title: tx('Stayer'), glyph: 'timer', goal: (s) => n(s, 'long', 5) },
  { id: 'room-first', name: tx('Table for two'), desc: tx('Finish a room game with someone on their own phone.'), title: tx('Plus one'), glyph: 'phone', goal: () => ({ now: 0, target: 1 }) },
  { id: 'friend-game', name: tx('With friends'), desc: tx('Finish a room game with a friend from your Hub.'), title: tx('Good company'), glyph: 'heart', goal: () => ({ now: 0, target: 1 }) },
  { id: 'win-1', name: tx('Winner'), desc: tx('Win a room game against at least two others.'), title: tx('Winner'), glyph: 'star', goal: (s) => n(s, 'wins', 1) },
  { id: 'solved-1', name: tx('Solved it'), desc: tx('Solve a solitaire.'), title: tx('Puzzler'), glyph: 'cards', goal: () => ({ now: 0, target: 1 }) },
  // Rare
  { id: 'weeks-4', name: tx('Every week'), desc: tx('Finish 3 games a week, 4 weeks in a row.'), title: tx('Weekly'), glyph: 'again', goal: (s) => n(s, 'weeks', 4) },
  { id: 'categories-all', name: tx('All-rounder'), desc: tx('Finish games from every category.'), title: tx('All-rounder'), glyph: 'target', goal: (s) => ({ now: s.categories ?? 0, target: s.all_categories || 6 }) },
  { id: 'long-25', name: tx('Marathon'), desc: tx('Finish 25 long games at their full length.'), title: tx('Marathoner'), glyph: 'footprints', goal: (s) => n(s, 'long', 25) },
  { id: 'wins-10', name: tx('Champion'), desc: tx('Win 10 room games against at least two others.'), title: tx('Champion'), glyph: 'shield', goal: (s) => n(s, 'wins_counted', 10) },
  { id: 'crew-6', name: tx('Big table'), desc: tx('Finish a room game with 6 players, each on their own phone.'), title: tx('Table captain'), glyph: 'group', goal: (s) => n(s, 'crew', 6) },
  { id: 'friends-5', name: tx('Inner circle'), desc: tx('Play room games with 5 different friends.'), title: tx('Crew boss'), glyph: 'guys', goal: (s) => n(s, 'friends', 5) },
  // Legendary
  { id: 'games-250', name: tx('Lifer'), desc: tx('Finish 250 games.'), title: tx('Lifer'), glyph: 'fire', goal: (s) => n(s, 'games', 250) },
  { id: 'games-500', name: tx('Regular'), desc: tx('Finish 500 games.'), title: tx('Regular Player'), glyph: 'trophy', goal: (s) => n(s, 'games', 500) },
  { id: 'games-1000', name: tx('Veteran'), desc: tx('Finish 1,000 games.'), title: tx('Veteran'), glyph: 'crown', goal: (s) => n(s, 'games', 1000) },
  { id: 'games-10000', name: tx('Ten thousand'), desc: tx('Finish 10,000 games.'), title: tx('Living legend'), glyph: 'finish', goal: (s) => n(s, 'games', 10000) },
  // Account
  { id: 'verified-account', name: tx('All Set!'), desc: tx('Sign in with Apple or Google, or confirm your email address.'), title: tx('Verified'), glyph: 'check', goal: (_s, _g, server) => ({ now: server?.verified ? 1 : 0, target: 1 }) },
  { id: 'weeks-12', name: tx('Twelve weeks'), desc: tx('Finish 3 games a week, 12 weeks in a row.'), title: tx('Unstoppable'), glyph: 'zap', goal: (s) => n(s, 'weeks', 12) },
  { id: 'wins-50', name: tx('Hall of fame'), desc: tx('Win 50 room games against at least two others.'), title: tx('Hall of famer'), glyph: 'goal', goal: (s) => n(s, 'wins_strong', 50), linked: true },
  { id: 'people-25', name: tx('Social butterfly'), desc: tx('Play room games with 25 different people.'), title: tx('Social butterfly'), glyph: 'unicorn', goal: (s) => n(s, 'people', 25), linked: true },
] as const satisfies readonly Def[];

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];

export interface AchievementState {
  id: AchievementId;
  name: string;
  desc: string;
  title: string;
  glyph: GlyphName;
  now: number;
  target: number;
  done: boolean;
  /** Locked until the account is linked to Apple or Google. */
  needsLink: boolean;
  /** What it pays, from the server; null until the server answered or when it pays nothing. */
  reward: Reward | null;
}

const count = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);

/** The server's achievements_mine(), checked; null when it's not an answer. */
export function cleanAchievements(raw: unknown): ServerAchievements | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { unlocked?: unknown; linked?: unknown; verified?: unknown; rewards?: unknown; stats?: unknown };
  if (!Array.isArray(r.unlocked)) return null;
  const rewards = new Map<string, Reward>();
  if (r.rewards && typeof r.rewards === 'object') {
    for (const [id, v] of Object.entries(r.rewards as Record<string, unknown>)) {
      const x = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
      const amount = (y: unknown) => (typeof y === 'number' && Number.isInteger(y) && y > 0 ? y : null);
      rewards.set(id, { xp: amount(x.xp), coins: amount(x.coins) });
    }
  }
  const stats = Object.fromEntries(Object.entries(r.stats && typeof r.stats === 'object' ? r.stats : {}).map(([k, v]) => [k, count(v)])) as Stats;
  return { unlocked: new Set(r.unlocked.filter((id): id is string => typeof id === 'string')), linked: r.linked === true, verified: r.verified === true, rewards, stats };
}

/** Every achievement with the server's progress (capped at the target); nothing unlocked without the server. */
export function achievements(server: ServerAchievements | null, games: number): AchievementState[] {
  return ACHIEVEMENTS.map((a) => {
    const done = server?.unlocked.has(a.id) ?? false;
    const { now, target } = a.goal(server?.stats ?? {}, games, server);
    const reward = server?.rewards.get(a.id) ?? null;
    const linked = 'linked' in a && a.linked;
    return { id: a.id, name: a.name, desc: a.desc, title: a.title, glyph: a.glyph, now: done ? target : Math.min(now, target), target, done, needsLink: linked && !server?.linked, reward: reward && (reward.xp || reward.coins) ? reward : null };
  });
}

/** This account's achievements, worked out on the server now. */
export async function fetchAchievements(): Promise<ServerAchievements | null> {
  const { data, error } = await (await signedIn()).rpc('achievements_mine');
  if (error) cloudFail(error);
  return cleanAchievements(data);
}

/** The title worn: only one the player has unlocked, else none. */
export const wornTitle = (picked: unknown, list: AchievementState[]) => list.find((a) => a.done && a.id === picked) ?? null;
