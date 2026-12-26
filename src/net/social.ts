import { load, save } from '../lib/storage';
import type { StoryFile } from '../lib/storyFile';
import { alreadySignedIn, cleanCode, cloudFail, cloudOn, CloudError, keptUser, signedIn } from './cloud';
import { lastAnswer } from './last';

/*
 * The Hub's social part on the server (supabase/migrations/20261208000000_social.sql): a profile
 * with a friend code, friends, the friends' leaderboard and stories (the home screen's widget). Joining
 * is a choice: until then nothing about this phone is on the server. Everything here can fail (offline,
 * no backend): the screens say so and the rest of the app works on. The server also knows groups and
 * an activity feed: the app doesn't use them any more.
 */

export interface SocialMe {
  handle: string;
  name: string;
  color: string;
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
  return { ...person(r), showStats: r.show_stats !== false, showOnline: r.show_online !== false, username: name(r.username) };
}

export const lastFriends = lastAnswer<{ me: SocialMe | null; friends: Friend[] }>();
/** My profile there and my friends, asked for at the same time. */
export async function fetchFriends() {
  // Without a profile the server refuses the list.
  const none = (e: unknown): Friend[] => {
    if (e instanceof CloudError && e.kind === 'not-found') return [];
    throw e;
  };
  const [me, friends] = await Promise.all([socialMe(), listFriends().catch(none)]);
  return lastFriends.set({ me, friends });
}

/** Join (or update the name and colour): returns the friend code. */
export async function joinSocial(name: string, color: string): Promise<string> {
  const handle = await call<string>('social_join', { p_name: name, p_color: color });
  save(JOINED_KEY, handle);
  return handle;
}

export const setOnline = (on: boolean) => call<void>('social_online', { p_on: on });
export const setShowStats = (on: boolean) => call<void>('social_privacy', { p_activity: null, p_stats: on });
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

const board = (data: unknown): BoardRow[] =>
  rows(data).map((r) => ({
    ...person(r),
    mine: r.mine === true,
    played: Object.fromEntries(Object.entries((r.played && typeof r.played === 'object' ? r.played : {}) as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] >= 0)),
  }));
export const friendsBoard = async () => board(await call('friends_board'));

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
 * A game finished on this phone: the friends' leaderboard gets the new counts, when this phone has
 * joined. Fire and forget: offline or failing, the game is still counted on the phone.
 */
export function shareFinished(played: Record<string, number>) {
  if (!cloudOn || !joinedHandle()) return;
  void publishStats(played).catch(() => undefined);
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

export const lastStats = lastAnswer<VerifiedStats | null>();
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
  const stats = readVerified(data);
  return handle ? stats : lastStats.set(stats);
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

/* ---------- Stories (supabase/migrations/20270115000000_story_media.sql) ---------- */

/** The longest text on a picture (the server takes up to 200), and how many there can be. */
export const STORY_TEXT_MAX = 80;
export const STORY_TEXTS = 10;

/** A text on a picture or video: its middle (0 to 1 of the width and height), its size and colour. */
export interface StoryText {
  t: string;
  x: number;
  y: number;
  s: number;
  c: string;
}
export interface Story {
  id: string;
  /** The file's name in the private bucket (storyUrl). */
  media: string;
  video: boolean;
  texts: StoryText[];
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

const within = (v: unknown, from: number, to: number) => typeof v === 'number' && v >= from && v <= to;
const storyTexts = (data: unknown): StoryText[] =>
  rows(data)
    .filter((e) => e && str(e.t) && within(e.x, 0, 1) && within(e.y, 0, 1) && within(e.s, 0.3, 5) && /^#[0-9a-f]{6}$/.test(str(e.c)))
    .map(({ t, x, y, s, c }) => ({ t, x, y, s, c }) as StoryText);

/** The feed's rows (by person, oldest first) as one ring per person: yours, those with something new, the others. */
export function storyRings(data: unknown): StoryRing[] {
  const out: StoryRing[] = [];
  for (const r of rows(data)) {
    const media = str(r.media);
    // (Without a file it is a text story of an earlier version.)
    if (!str(r.id) || !media) continue;
    const story: Story = { id: str(r.id), media, video: !media.endsWith('.jpg'), texts: storyTexts(r.texts), at: Date.parse(str(r.created_at)) || 0, seen: r.seen === true };
    const p = person(r);
    const ring = out.find((x) => x.handle === p.handle);
    if (ring) {
      ring.stories.push(story);
      ring.unseen ||= !story.seen;
    } else out.push({ ...p, mine: r.mine === true, stories: [story], unseen: !story.seen });
  }
  const rank = (r: StoryRing) => (r.mine ? 0 : r.unseen ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}

export const lastStories = lastAnswer<StoryRing[]>();
export const storyFeed = async () => lastStories.set(storyRings(await call('stories_feed')));

const files = async () => (await signedIn()).storage.from('stories');

/** The file goes into your own folder of the bucket, then the story names it. */
export async function postStory(file: StoryFile, texts: StoryText[]) {
  const bucket = await files();
  const path = `${keptUser()?.id}/${crypto.randomUUID()}.${file.ext}`;
  const { error } = await bucket.upload(path, file.blob, { contentType: file.blob.type });
  if (error) cloudFail(error);
  try {
    await call('story_share', { p_media: path, p_texts: texts });
  } catch (e) {
    void bucket.remove([path]).catch(() => undefined);
    throw e;
  }
}

/** Its file goes with it (dropOldStories tries again, should this fail). */
export async function deleteStory(story: { id: string; media: string }) {
  await call('story_delete', { p_id: story.id });
  await (await files()).remove([story.media]).catch(() => undefined);
}

/** Takes your files off whose story is over: `live` are the ones still shown. One just sent, by another phone too, stays. */
export async function dropOldStories(live: string[]) {
  const me = keptUser()?.id;
  const bucket = await files();
  const { data } = await bucket.list(me);
  const over = (data ?? []).filter((f) => !live.includes(`${me}/${f.name}`) && Date.parse(f.created_at ?? '') < Date.now() - 3600_000);
  if (over.length) await bucket.remove(over.map((f) => `${me}/${f.name}`));
}

/** How long an address of a file works, s. */
const URL_S = 3600;
const urls = new Map<string, { url: Promise<string>; until: number }>();
/** The address of a story's file: the server gives it to friends only, for an hour. */
export function storyUrl(media: string): Promise<string> {
  const kept = urls.get(media);
  if (kept && kept.until > Date.now()) return kept.url;
  const url = files().then(async (bucket) => {
    const { data, error } = await bucket.createSignedUrl(media, URL_S);
    if (error) cloudFail(error);
    return data.signedUrl;
  });
  // (Five minutes less, so a video doesn't stop in the middle. Not kept when it failed.)
  urls.set(media, { url, until: Date.now() + (URL_S - 300) * 1000 });
  url.catch(() => urls.delete(media));
  return url;
}

/** Fire and forget: a story that failed to be marked seen just stays green. */
export const markStorySeen = (id: string) => void call('story_seen', { p_id: id }).catch(() => undefined);
export const reportStory = (id: string, reason: string) => call<void>('story_report', { p_id: id, p_reason: reason });
