import { load, save } from '../lib/storage';
import { cleanCode, cloudFail, cloudOn, CloudError, signedIn } from './cloud';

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
}

export type FriendState = 'friend' | 'incoming' | 'outgoing' | 'blocked';
export interface Friend {
  handle: string;
  name: string;
  color: string;
  state: FriendState;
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
const rows = (data: unknown) => (Array.isArray(data) ? (data as Record<string, unknown>[]) : []);

/** This user's profile on the server, or null before joining. */
export async function socialMe(): Promise<SocialMe | null> {
  const r = rows(await call('social_me'))[0];
  if (!r) {
    save(JOINED_KEY, null);
    return null;
  }
  save(JOINED_KEY, str(r.handle));
  return { ...person(r), showActivity: r.show_activity !== false, showStats: r.show_stats !== false };
}

/** Join (or update the name and colour): returns the friend code. */
export async function joinSocial(name: string, color: string): Promise<string> {
  const handle = await call<string>('social_join', { p_name: name, p_color: color });
  save(JOINED_KEY, handle);
  return handle;
}

export const setPrivacy = (activity: boolean | null, stats: boolean | null) => call<void>('social_privacy', { p_activity: activity, p_stats: stats });
export const publishStats = (played: Record<string, number>) => call<void>('social_publish', { p_played: played });

export type AddResult = 'requested' | 'friends' | 'not-found';
export const addFriend = async (handle: string) => (await call<AddResult>('friend_add', { p_handle: cleanHandle(handle) })) ?? 'not-found';
export const answerFriend = (handle: string, accept: boolean) => call<void>('friend_answer', { p_handle: handle, p_accept: accept });
export const removeFriend = (handle: string) => call<void>('friend_remove', { p_handle: handle });
export const blockFriend = (handle: string) => call<void>('friend_block', { p_handle: handle });
export const unblockFriend = (handle: string) => call<void>('friend_unblock', { p_handle: handle });

const STATES: FriendState[] = ['friend', 'incoming', 'outgoing', 'blocked'];
export async function listFriends(): Promise<Friend[]> {
  return rows(await call('social_friends'))
    .filter((r) => STATES.includes(r.state as FriendState))
    .map((r) => ({ ...person(r), state: r.state as FriendState }));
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
