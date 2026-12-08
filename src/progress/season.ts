import { load, save } from '../lib/storage';
import { cloudFail, cloudOn, signedIn } from '../net/cloud';
import { setRewards } from '../premium/store';

/*
 * The Season Pass (spec §8): two tracks of rewards over a season, earned with XP from finished
 * games. Every value (dates, XP per game, levels, rewards) comes from the server's running season
 * (supabase/migrations/20261208000200_progress.sql); the app invents none. No season running, or
 * no server: the pass says so.
 */

export interface Reward {
  /** A Collection look's entitlement id, without the `item:` (premium/cosmetics.ts). */
  item: string;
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
  xpPerGame: number;
  levels: Level[];
  /** This player's XP in it, the rewards claimed ("level:track") and whether the premium track is theirs. */
  xp: number;
  claims: Set<string>;
  premium: boolean;
}

const reward = (r: unknown): Reward | null => {
  const item = (r as { item?: unknown } | null)?.item;
  return typeof item === 'string' && /^[a-z0-9][a-z0-9._-]{0,63}$/.test(item) ? { item } : null;
};
const int = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : null);

/** The server's season_current(), checked; null when none is running (or it's malformed). */
export function cleanSeason(raw: unknown): Season | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const startsAt = Date.parse(String(r.starts_at));
  const endsAt = Date.parse(String(r.ends_at));
  const xpPerGame = int(r.xp_per_game);
  if (typeof r.id !== 'string' || typeof r.name !== 'string' || !(endsAt > startsAt) || !xpPerGame || !Array.isArray(r.levels)) return null;
  const levels = r.levels.map((l) => ({ xp: int((l as Level | null)?.xp), free: reward((l as Level | null)?.free), premium: reward((l as Level | null)?.premium) }));
  if (!levels.length || levels.some((l) => l.xp === null)) return null;
  const claims = new Set(
    (Array.isArray(r.claims) ? r.claims : [])
      .map((c) => c as { level?: unknown; track?: unknown })
      .filter((c) => int(c.level) !== null && (c.track === 'free' || c.track === 'premium'))
      .map((c) => `${c.level}:${c.track}`),
  );
  return { id: r.id, name: r.name, startsAt, endsAt, xpPerGame, levels: levels as Level[], xp: int(r.xp) ?? 0, claims, premium: r.premium === true };
}

/** How many levels the player has reached. */
export const reached = (s: Season) => s.levels.filter((l) => s.xp >= l.xp).length;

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

/** The season this phone joined by opening the pass (so finished games earn XP), until it ends. */
const JOINED = 'season';
const PENDING = 'xp-pending';
const PENDING_MAX = 60;
/** Set once anything was claimed: the rewards are fetched on every start from then on. */
const CLAIMED = 'season-claimed';

const joinedUntil = () => {
  const v = load<{ until?: unknown } | null>(JOINED, null);
  return typeof v?.until === 'number' ? v.until : 0;
};

/** Open the pass: the running season (null: none), and this phone now earns XP in it. */
export async function fetchSeason(): Promise<Season | null> {
  const sb = await signedIn();
  await flushXp().catch(() => undefined);
  const { data, error } = await sb.rpc('season_current');
  if (error) cloudFail(error);
  const s = cleanSeason(data);
  save(JOINED, s ? { until: s.endsAt } : null);
  void fetchRewards().catch(() => undefined);
  return s;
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

/** A game finished on this phone: its XP, when a joined season runs. Kept until sent (offline). */
export function earnXp(at: number) {
  if (!cloudOn || Date.now() >= joinedUntil()) return;
  save(PENDING, [...pendingXp(), `game:${at}`].slice(-PENDING_MAX));
  void flushXp().catch(() => undefined);
}

let flushing: Promise<void> | null = null;
const pendingXp = () => load<unknown[]>(PENDING, []).filter((e): e is string => typeof e === 'string');
/** Send the queued games, the ones added while sending too. */
function flushXp(): Promise<void> {
  flushing ??= (async () => {
    try {
      const sb = await signedIn();
      const sent = new Set<string>();
      for (let event = pendingXp()[0]; event !== undefined && !sent.has(event); event = pendingXp()[0]) {
        sent.add(event);
        const { error } = await sb.rpc('xp_game', { p_event: event });
        // Over the day's limit: keep the rest for tomorrow.
        if (error) return error.code === '54000' ? undefined : cloudFail(error);
        // Counted (or no season runs any more, which counts nothing): off the queue.
        save(PENDING, pendingXp().filter((e) => e !== event));
      }
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** Started with the app: rewards claimed earlier are owned again (only once something was claimed). */
export function loadRewards() {
  if (cloudOn && load<unknown>(CLAIMED, false) === true) void fetchRewards().catch(() => undefined);
  // Games finished offline (or while a send failed) go out now.
  if (cloudOn && pendingXp().length) void flushXp().catch(() => undefined);
}

/** The server forgot this user's XP and claims (Delete my data): so does this phone. */
export function forgetProgress() {
  setRewards([]);
  save(CLAIMED, false);
  save(JOINED, null);
  save(PENDING, []);
}
