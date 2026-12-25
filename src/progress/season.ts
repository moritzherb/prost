import { forgetShop } from '../economy/shop';
import { load, save } from '../lib/storage';
import { cloudFail, cloudOn, keptUser, signedIn } from '../net/cloud';
import { forgetAnswers, lastAnswer } from '../net/last';
import { setRewards } from '../premium/store';
import { flushFinishes, forgetSessions } from './sessions';

/*
 * The Season Pass (spec §8): two tracks of rewards over a season, earned with XP from verified
 * games and released achievement XP. Every value (dates, levels, rewards, the player's XP) comes
 * from the server's running season (supabase/migrations/20261210000000_verified_sessions.sql); the
 * app invents and counts none. No season running, or no server: the pass says so.
 */

export type Rarity = 'common' | 'rare' | 'legendary';
export interface Reward {
  /** The season look's id; owned as season_item:<season>:<item> once claimed (never an item:). */
  item: string;
  rarity?: Rarity;
}
export interface Level {
  xp: number;
  free: Reward | null;
  premium: Reward | null;
}
export type Track = 'free' | 'premium';
export interface Season {
  id: string;
  name: string;
  startsAt: number;
  endsAt: number;
  levels: Level[];
  /** This player's XP in it (after the caps), the rewards claimed ("level:track") and whether the premium track is theirs. */
  xp: number;
  /** Achievement XP still waiting in the account's bank (released week by week). */
  bank: number;
  claims: Set<string>;
  premium: boolean;
}

const RARITIES: readonly unknown[] = ['common', 'rare', 'legendary'];
const reward = (r: unknown): Reward | null => {
  const { item, rarity } = (r ?? {}) as { item?: unknown; rarity?: unknown };
  if (typeof item !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(item)) return null;
  return RARITIES.includes(rarity) ? { item, rarity: rarity as Rarity } : { item };
};
const int = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : null);

/** The server's season_current(), checked; null when none is running (or it's malformed). */
export function cleanSeason(raw: unknown): Season | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const startsAt = Date.parse(String(r.starts_at));
  const endsAt = Date.parse(String(r.ends_at));
  if (typeof r.id !== 'string' || typeof r.name !== 'string' || !(endsAt > startsAt) || !Array.isArray(r.levels)) return null;
  const levels = r.levels.map((l) => ({ xp: int((l as Level | null)?.xp), free: reward((l as Level | null)?.free), premium: reward((l as Level | null)?.premium) }));
  if (!levels.length || levels.some((l) => l.xp === null)) return null;
  const claims = new Set(
    (Array.isArray(r.claims) ? r.claims : [])
      .map((c) => c as { level?: unknown; track?: unknown })
      .filter((c) => int(c.level) !== null && (c.track === 'free' || c.track === 'premium'))
      .map((c) => `${c.level}:${c.track}`),
  );
  return { id: r.id, name: r.name, startsAt, endsAt, levels: levels as Level[], xp: int(r.xp) ?? 0, bank: int(r.bank) ?? 0, claims, premium: r.premium === true };
}

/** How many levels the player has reached. */
export const reached = (s: Season) => s.levels.filter((l) => s.xp >= l.xp).length;

/** The XP since the last level reached, and how much of it the next level takes; null once every level is reached. */
export function toNext(s: Season): { have: number; need: number } | null {
  const at = reached(s);
  if (at === s.levels.length) return null;
  const from = at ? s.levels[at - 1].xp : 0;
  return { have: s.xp - from, need: s.levels[at].xp - from };
}

/**
 * How high the liquid stands in the pass's pipes, in rows from the bottom: level k's node sits at
 * k - 0.5, and between two nodes it rises with the XP. Full once the last level is reached.
 */
export function liquid(s: Season): number {
  const xs = s.levels.map((l) => l.xp);
  if (s.xp <= 0 || !xs.length) return 0;
  if (s.xp < xs[0]) return (0.5 * s.xp) / Math.max(1, xs[0]);
  for (let k = 1; k < xs.length; k++) if (s.xp < xs[k]) return k - 0.5 + (s.xp - xs[k - 1]) / Math.max(1, xs[k] - xs[k - 1]);
  return xs.length;
}

/**
 * The rewards waiting to be claimed: every reached level's reward not yet claimed, the premium ones
 * only when the premium track is unlocked. Retroactive: levels reached before buying count.
 */
export function claimable(s: Season, premiumTrack: boolean): { level: number; track: Track; reward: Reward }[] {
  const out: { level: number; track: Track; reward: Reward }[] = [];
  s.levels.forEach((l, level) => {
    if (s.xp < l.xp) return;
    for (const track of ['free', 'premium'] as const) {
      const r = l[track];
      if (r && !s.claims.has(`${level}:${track}`) && (track === 'free' || premiumTrack)) out.push({ level, track, reward: r });
    }
  });
  return out;
}

const WEEK_MS = 7 * 86_400_000;
/** The week of the season it is (1-based) and how many it has. */
export const weekOf = (s: Season, now: number) => ({
  week: Math.min(Math.max(1, Math.floor((now - s.startsAt) / WEEK_MS) + 1), Math.ceil((s.endsAt - s.startsAt) / WEEK_MS)),
  weeks: Math.ceil((s.endsAt - s.startsAt) / WEEK_MS),
});

/* ---------- Server ---------- */

/** Set once anything was claimed: a guest's app fetches the rewards on every start from then on. */
const CLAIMED = 'season-claimed';

export const lastSeason = lastAnswer<Season | null>();
/** Open the pass: the running season (null: none). */
export async function fetchSeason(): Promise<Season | null> {
  const sb = await signedIn();
  await flushFinishes();
  const { data, error } = await sb.rpc('season_current');
  if (error) cloudFail(error);
  void fetchRewards().catch(() => undefined);
  return lastSeason.set(cleanSeason(data));
}

/** The rewards claimed in every season, added to what's owned (in memory, like purchases). */
export async function fetchRewards() {
  const { data, error } = await (await signedIn()).rpc('season_rewards');
  if (error) cloudFail(error);
  setRewards(data);
}

export async function claim(level: number, track: Track, season: string) {
  const { error } = await (await signedIn()).rpc('season_claim', { p_season: season, p_level: level, p_track: track });
  if (error) cloudFail(error);
  save(CLAIMED, true);
  await fetchRewards();
}

/** Started with the app: rewards claimed earlier are owned again. An account may have claimed them on another phone. */
export function loadRewards() {
  if (cloudOn && (load<unknown>(CLAIMED, false) === true || keptUser()?.is_anonymous === false)) void fetchRewards().catch(() => undefined);
  // Games finished while a report failed go out now.
  if (cloudOn) void flushFinishes();
}

/** The server forgot this user's XP and claims (Delete my data): so does this phone. */
export function forgetProgress() {
  setRewards([]);
  forgetShop();
  save(CLAIMED, false);
  forgetSessions();
  forgetAnswers();
}
