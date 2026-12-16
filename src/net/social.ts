import { load, save } from '../lib/storage';
import { alreadySignedIn, cleanCode, cloudFail, cloudOn, CloudError, signedIn } from './cloud';

/*
 * The Hub's social part on the server (supabase/migrations/20261208000000_social.sql): a profile
 * with a friend code, friends, groups, the activity feed and the friends' leaderboards. Joining is
 * a choice: until then nothing about this phone is on the server. Everything here can fail
 * (offline, no backend): the screens say so and the rest of the app works on.
 */

export interface SocialMe {
  handle: string;
  name: string;
  color: string;
  showActivity: boolean;
  showStats: boolean;
  /** Friends see when the app is open (supabase/migrations/20261219000000_social_accounts.sql). */
  showOnline: boolean;
  /** The account's username, or null for a guest. */
  username: string | null;
}

export type FriendState = 'friend' | 'incoming' | 'outgoing' | 'blocked';
export interface Friend {
  handle: string;
  name: string;
  color: string;
  state: FriendState;
  /** Their account's username, or null for a guest. */
  username: string | null;
  /** Friends only: the app was open in the last five minutes (null: not shown, or not a friend). */
  online: boolean | null;
}

export interface GroupMember {
  handle: string;
  name: string;
  color: string;
}
export interface Group {
  id: string;
  name: string;
  code: string;
  mine: boolean;
  members: GroupMember[];
}

export type ActivityKind = 'result' | 'record' | 'challenge' | 'game-night' | 'design';
export interface Activity {
  handle: string;
  name: string;
  color: string;
  kind: ActivityKind;
  game: string | null;
  value: number | null;
  at: number;
  mine: boolean;
}

export interface BoardRow {
  handle: string;
  name: string;
  color: string;
  mine: boolean;
  played: Record<string, number>;
}

/** Joined on this phone (so finished games are shared): its friend code. Not a secret, not proof of anything. */
const JOINED_KEY = 'social';
export const joinedHandle = () => {
  const v = load<unknown>(JOINED_KEY, null);
  return typeof v === 'string' && /^[A-HJKMNP-Z2-9]{8}$/.test(v) ? v : null;
};

/** The server's social data is gone (Delete my data): this phone isn't joined any more. */
export const forgetJoined = () => save(JOINED_KEY, null);

/** A friend code typed in: 8 letters, in two groups of four to read out. */
export const handleText = (h: string) => `${h.slice(0, 4)}-${h.slice(4)}`;
export const cleanHandle = (typed: string) => cleanCode(typed).slice(0, 8);

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!cloudOn) throw new CloudError('off');
  const { data, error } = await (await signedIn()).rpc(fn, args);
  if (error) {
    // No profile on the server (deleted, or another phone's data restored here): join again.
    if (error.code === 'P0002') {
      save(JOINED_KEY, null);
      throw new CloudError('not-found');
    }
    cloudFail(error);
  }
  return data as T;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const person = (r: Record<string, unknown>) => ({ handle: str(r.handle), name: str(r.name), color: /^#[0-9a-f]{6}$/i.test(str(r.color)) ? str(r.color) : '#6b95ff' });
const name = (v: unknown) => (typeof v === 'string' && USERNAME.test(v) ? v : null);
const rows = (data: unknown) => (Array.isArray(data) ? (data as Record<string, unknown>[]) : []);

/** This user's profile on the server, or null before joining. */
export async function socialMe(): Promise<SocialMe | null> {
  const r = rows(await call('social_me'))[0];
  if (!r) {
    save(JOINED_KEY, null);
    return null;
  }
  save(JOINED_KEY, str(r.handle));
  return { ...person(r), showActivity: r.show_activity !== false, showStats: r.show_stats !== false, showOnline: r.show_online !== false, username: name(r.username) };
}

/** Join (or update the name and colour): returns the friend code. */
export async function joinSocial(name: string, color: string): Promise<string> {
  const handle = await call<string>('social_join', { p_name: name, p_color: color });
  save(JOINED_KEY, handle);
  return handle;
}

export const setOnline = (on: boolean) => call<void>('social_online', { p_on: on });
export const setPrivacy = (activity: boolean | null, stats: boolean | null) => call<void>('social_privacy', { p_activity: activity, p_stats: stats });
export const publishStats = (played: Record<string, number>) => call<void>('social_publish', { p_played: played });

export type AddResult = 'requested' | 'friends' | 'not-found';
export const addFriend = async (handle: string) => (await call<AddResult>('friend_add', { p_handle: cleanHandle(handle) })) ?? 'not-found';
export const addFriendByUsername = async (username: string) => (await call<AddResult>('friend_add_username', { p_name: username.trim().replace(/^@/, '') })) ?? 'not-found';

/** A username as typed (an @ in front is fine), the same rule as the server's. */
export const USERNAME = /^[A-Za-z0-9_.]{3,20}$/;

/**
 * What was typed in the add box: a friend code (8 letters of the code alphabet, a dash or spaces
 * allowed) or a username. '@name', or anything with _ or . or of another length, is a username.
 * 'both' is a typed word that could be either: the code is asked first, then the username.
 */
export function addTarget(typed: string): 'code' | 'username' | 'both' | null {
  const raw = typed.trim();
  if (raw.startsWith('@')) return USERNAME.test(raw.slice(1)) ? 'username' : null;
  const asCode = /^[A-Za-z0-9]{4}[- ]?[A-Za-z0-9]{4}$/.test(raw) && cleanHandle(raw).length === 8;
  const asName = USERNAME.test(raw);
  return asCode && asName ? 'both' : asCode ? 'code' : asName ? 'username' : null;
}

/** Ask someone by their code or username, whichever was typed (see addTarget). */
export async function addFriendTyped(typed: string): Promise<AddResult> {
  const target = addTarget(typed);
  if (!target) return 'not-found';
  if (target === 'username') return addFriendByUsername(typed);
  const r = await addFriend(typed);
  return r === 'not-found' && target === 'both' ? addFriendByUsername(typed) : r;
}

export const answerFriend = (handle: string, accept: boolean) => call<void>('friend_answer', { p_handle: handle, p_accept: accept });
export const removeFriend = (handle: string) => call<void>('friend_remove', { p_handle: handle });
export const blockFriend = (handle: string) => call<void>('friend_block', { p_handle: handle });
export const unblockFriend = (handle: string) => call<void>('friend_unblock', { p_handle: handle });

const STATES: FriendState[] = ['friend', 'incoming', 'outgoing', 'blocked'];
export async function listFriends(): Promise<Friend[]> {
  return rows(await call('social_friends'))
    .filter((r) => STATES.includes(r.state as FriendState))
    .map((r) => ({ ...person(r), state: r.state as FriendState, username: name(r.username), online: r.state === 'friend' && typeof r.online === 'boolean' ? r.online : null }));
}

export async function createGroup(name: string): Promise<{ id: string; code: string }> {
  const r = rows(await call('group_create', { p_name: name }))[0];
  return { id: str(r?.id), code: str(r?.code) };
}
export type JoinResult = 'joined' | 'not-found' | 'full';
export const joinGroup = async (code: string) => (await call<JoinResult>('group_join', { p_code: cleanCode(code).slice(0, 6) })) ?? 'not-found';
export const leaveGroup = (id: string) => call<void>('group_leave', { p_id: id });
export const deleteGroup = (id: string) => call<void>('group_delete', { p_id: id });
export async function myGroups(): Promise<Group[]> {
  return rows(await call('social_groups_mine')).map((r) => ({
    id: str(r.id),
    name: str(r.name),
    code: str(r.code),
    mine: r.mine === true,
    members: rows(r.members).map(person),
  }));
}

const KINDS: ActivityKind[] = ['result', 'record', 'challenge', 'game-night', 'design'];
export async function feed(): Promise<Activity[]> {
  return rows(await call('social_feed'))
    .filter((r) => KINDS.includes(r.kind as ActivityKind))
    .map((r) => ({
      ...person(r),
      kind: r.kind as ActivityKind,
      game: typeof r.game === 'string' ? r.game : null,
      value: typeof r.value === 'number' ? r.value : null,
      at: Date.parse(str(r.created_at)) || 0,
      mine: r.mine === true,
    }));
}

const board = (data: unknown): BoardRow[] =>
  rows(data).map((r) => ({
    ...person(r),
    mine: r.mine === true,
    played: Object.fromEntries(Object.entries((r.played && typeof r.played === 'object' ? r.played : {}) as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] >= 0)),
  }));
export const friendsBoard = async () => board(await call('friends_board'));
export const groupBoard = async (id: string) => board(await call('group_board', { p_id: id }));

/** A board's total games per person, the most first (ties by name). */
export const ranked = (rows: BoardRow[]) =>
  rows.map((r) => ({ ...r, total: Object.values(r.played).reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

/** Two people's games side by side, every game either played, the most played first. */
export function headToHead(a: Record<string, number>, b: Record<string, number>) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .map((game) => ({ game, a: a[game] ?? 0, b: b[game] ?? 0 }))
    .sort((x, y) => y.a + y.b - (x.a + x.b) || x.game.localeCompare(y.game));
}

/**
 * A game finished on this phone: share it (and the updated counts) when this phone has joined.
 * Fire and forget: offline or failing, the game is still counted on the phone.
 */
export function shareFinished(game: string, played: Record<string, number>) {
  if (!cloudOn || !joinedHandle()) return;
  void publishStats(played).catch(() => undefined);
  void call('activity_post', { p_kind: 'result', p_game: game, p_value: null }).catch(() => undefined);
}

/** A game night played to its last game. */
export function shareGameNight(games: number) {
  if (!cloudOn || !joinedHandle()) return;
  void call('activity_post', { p_kind: 'game-night', p_game: null, p_value: games }).catch(() => undefined);
}

/** What the server verified (games it saw finish, room wins and losses, achievements). */
export interface VerifiedStats {
  games: number;
  wins: number;
  losses: number;
  achievements: number;
  /** Yours only: verified games per game. A friend's come without (that is the Premium head-to-head). */
  byGame: Record<string, number>;
}
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
export function readVerified(data: unknown): VerifiedStats | null {
  if (!data || typeof data !== 'object') return null;
  const r = data as Record<string, unknown>;
  const by = r.by_game && typeof r.by_game === 'object' ? (r.by_game as Record<string, unknown>) : {};
  return {
    games: count(r.games),
    wins: count(r.wins),
    losses: count(r.losses),
    achievements: count(r.achievements),
    byGame: Object.fromEntries(Object.entries(by).filter((e): e is [string, number] => count(e[1]) > 0)),
  };
}

/**
 * Your verified stats (no friend code), or a friend's who shares them; null when there is nothing
 * to show (not signed in yet, or not a friend who shares). Never signs in by itself.
 */
export async function profileStats(handle?: string): Promise<VerifiedStats | null> {
  if (!cloudOn) return null;
  const sb = await alreadySignedIn();
  if (!sb) return null;
  const { data, error } = await sb.rpc('profile_stats', handle ? { p_handle: handle } : {});
  if (error) cloudFail(error);
  return readVerified(data);
}

/** How often the app says it is open, while it is in front. The server writes at most once a minute. */
const HEARTBEAT_MS = 2 * 60_000;

/**
 * "Active now" for friends: while the app is in front on a phone that has joined, a heartbeat now
 * and every two minutes. Nothing before joining, and nothing when hidden (friends see it go stale
 * after five minutes). Fire and forget. Returns a stop function.
 */
export function watchPresence(win: Pick<Window, 'setInterval' | 'clearInterval'> = window, doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document) {
  if (!cloudOn) return () => undefined;
  let timer: number | undefined;
  const beat = () => {
    if (joinedHandle()) void call('social_heartbeat').catch(() => undefined);
  };
  const update = () => {
    if (timer !== undefined) win.clearInterval(timer);
    timer = undefined;
    if (doc.visibilityState !== 'visible') return;
    beat();
    timer = win.setInterval(beat, HEARTBEAT_MS);
  };
  update();
  doc.addEventListener('visibilitychange', update);
  return () => {
    doc.removeEventListener('visibilitychange', update);
    if (timer !== undefined) win.clearInterval(timer);
  };
}

/* ---------- Stories (supabase/migrations/20261220000000_stories.sql) ---------- */

/** The longest story, in characters (the server's check too). */
export const STORY_MAX = 120;

export interface Story {
  id: string;
  body: string;
  game: string | null;
  at: number;
  seen: boolean;
}
/** One person's ring: their live stories, oldest first. Unseen while any of them is. */
export interface StoryRing {
  handle: string;
  name: string;
  color: string;
  mine: boolean;
  stories: Story[];
  unseen: boolean;
}

/** The feed's rows (yours first, then by person, oldest first) as one ring per person. */
export function storyRings(data: unknown): StoryRing[] {
  const out: StoryRing[] = [];
  for (const r of rows(data)) {
    const body = str(r.body);
    if (!str(r.id) || !body) continue;
    const story: Story = { id: str(r.id), body: body.slice(0, STORY_MAX), game: typeof r.game === 'string' ? r.game : null, at: Date.parse(str(r.created_at)) || 0, seen: r.seen === true };
    const p = person(r);
    const ring = out.find((x) => x.handle === p.handle);
    if (ring) {
      ring.stories.push(story);
      ring.unseen ||= !story.seen;
    } else out.push({ ...p, mine: r.mine === true, stories: [story], unseen: !story.seen });
  }
  return out;
}

export const storyFeed = async () => storyRings(await call('stories_feed'));
export const postStory = (body: string, game: string | null) => call<string>('story_post', { p_body: body.trim().slice(0, STORY_MAX), p_game: game });
export const deleteStory = (id: string) => call<void>('story_delete', { p_id: id });
/** Fire and forget: a story that failed to be marked seen just stays green. */
export const markStorySeen = (id: string) => void call('story_seen', { p_id: id }).catch(() => undefined);
export const reportStory = (id: string, reason: string) => call<void>('story_report', { p_id: id, p_reason: reason });
