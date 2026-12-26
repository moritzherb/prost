import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { isNative, toNative } from '../lib/native';
import { load } from '../lib/storage';
import { syncAfterRestore } from './accountSync';
import { captcha, captchaDown } from './captcha';

/*
 * The backend (Supabase, see supabase/migrations): shared Party boards and backups to move to a
 * new phone. Switched on by building with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (the
 * project's public key: safe in the app, the database's own rules decide what it may do).
 * Without them the app is exactly as before, and nothing here is offered.
 *
 * A phone signs in anonymously with its first game, or earlier when something else needs the server:
 * no e-mail, no password, nothing to see (docs/PHASE4_ACCOUNTS.md, "The automatic guest").
 */

/** The project's address only: a pasted API address (…/rest/v1/) would double the path of every call. */
const origin = (raw: string | undefined) => {
  try {
    return raw ? new URL(raw.trim()).origin : undefined;
  } catch {
    return raw?.trim() || undefined;
  }
};
export const SUPABASE_URL = origin(import.meta.env.VITE_SUPABASE_URL as string | undefined);
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const cloudOn = Boolean(SUPABASE_URL && SUPABASE_KEY);

/** Built for the test server: never the store app, whose server is another one. */
export const onStaging = SUPABASE_URL === 'https://ogbcrkazhvsjiiuxuiay.supabase.co';

/**
 * Where the sign-in is kept (not part of a backup: the new phone signs in on its own). Staging has its
 * own place: its app replaces the store app on a phone, or the other way round, and finds its data.
 */
const AUTH_KEYS = { store: 'prost:cloud-auth', staging: 'prost:cloud-auth-staging' };
const AUTH_KEY = onStaging ? AUTH_KEYS.staging : AUTH_KEYS.store;

let client: SupabaseClient | null = null;
function db() {
  if (!cloudOn) throw new CloudError('off');
  client ??= createClient(SUPABASE_URL!, SUPABASE_KEY!, { auth: { storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  return client;
}

export class CloudError extends Error {
  constructor(readonly kind: 'off' | 'offline' | 'not-found' | 'too-big' | 'premium' | 'account' | 'coins' | 'limit' | 'captcha' | 'captcha-down' | 'failed') {
    super(kind);
  }
}

/** Whether this phone is signed in. A kept sign-in that just can't be refreshed now throws: it must never be replaced by a new guest. */
async function hasSession(sb: SupabaseClient) {
  const { data, error } = await sb.auth.getSession();
  if (!data.session && error && load<unknown>(AUTH_KEY.slice('prost:'.length), null) !== null) throw new CloudError(navigator.onLine === false ? 'offline' : 'failed');
  return !!data.session;
}

/** Why there is no guest. `captcha`: the player didn't answer the check. `captcha-down`: the check itself doesn't work, here or between Supabase and the provider. */
const noGuest = (kind: CloudError['kind'] = 'failed') => new CloudError(navigator.onLine === false ? 'offline' : kind);
const asks: typeof captcha = () => captcha().catch((e: Error) => Promise.reject(noGuest(e.message === 'unanswered' ? 'captcha' : 'captcha-down')));

let entering: Promise<void> | null = null;
/**
 * Signed in, as a new guest if this phone has no sign-in yet: one guest, however many calls or tabs ask at once.
 * `check`: where that guest's CAPTCHA comes from, if one is needed (account.ts asks as part of the player's own step).
 */
export async function signedIn(check = asks) {
  const sb = db();
  entering ??= (async () => {
    if (await hasSession(sb)) return;
    const guest = async () => {
      if (await hasSession(sb)) return;
      const { error } = await sb.auth.signInAnonymously({ options: await check() });
      if (error) throw noGuest(captchaDown(error) ? 'captcha-down' : 'failed');
    };
    await (globalThis.navigator?.locks ? navigator.locks.request('prost:guest', guest) : guest());
  })().finally(() => {
    entering = null;
  });
  await entering;
  return sb;
}

/** The backend, only if this phone is signed in already (never makes an account); null otherwise. */
export async function alreadySignedIn(): Promise<SupabaseClient | null> {
  if (!cloudOn) return null;
  const sb = db();
  const { data } = await sb.auth.getSession();
  return data.session ? sb : null;
}

/** Who this phone is signed in as, read on the phone itself: also when the server can't be asked (offline, a sign-in to refresh). */
export const keptUser = () => load<{ user?: User } | null>(AUTH_KEY.slice('prost:'.length), null)?.user ?? null;

/** This phone's backend user id (signing in if needed); null when the backend is off or unreachable. */
export async function cloudUserId(): Promise<string | null> {
  if (!cloudOn) return null;
  try {
    const { data } = await (await signedIn()).auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/** Ask the server to re-read this user's purchases from RevenueCat (Edge Function sync-entitlements). */
export async function syncEntitlements() {
  const { error } = await (await signedIn()).functions.invoke('sync-entitlements', { method: 'POST' });
  if (error) throw new CloudError('failed');
}

/** A server error as one of the kinds the screens explain. */
export function cloudFail(error: { code?: string; message?: string }): never {
  if (globalThis.navigator?.onLine === false || /fetch|network/i.test(error.message ?? '')) throw new CloudError('offline');
  if (error.code === '23514' || error.code === '54000') throw new CloudError('too-big');
  // The server's own Premium check (share_content): the phone's view of Premium doesn't count there.
  if (error.code === '42501') throw new CloudError('premium');
  // Friends and stories are for accounts only (a guest's request).
  if (error.code === 'P0003') throw new CloudError('account');
  throw new CloudError('failed');
}

/* ---------- Codes ---------- */

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** What someone typed, as a code: capitals, without spaces and dashes. */
export function cleanCode(typed: string) {
  return typed
    .toUpperCase()
    .split('')
    .filter((c) => ALPHABET.includes(c))
    .join('');
}

/** A backup code in groups of four, for reading out and typing. */
export const groupCode = (code: string) => code.match(/.{1,4}/g)?.join('-') ?? code;

/* ---------- Boards ---------- */

/** Share a board (as boards.ts stores it): returns its 6-letter code. */
export async function shareBoard(name: string, stored: object): Promise<string> {
  const sb = await signedIn();
  const { data, error } = await sb.rpc('share_board', { p_name: name, p_board: stored });
  if (error) cloudFail(error);
  return String(data);
}

/** A shared board by its code (as stored; check it with fromStored before playing it). */
export async function fetchBoard(code: string): Promise<{ name: string; board: unknown }> {
  // Premium only, checked by the server (20261202000000_party_premium.sql): signed in first.
  const { data, error } = await (await signedIn()).rpc('get_board', { p_code: cleanCode(code) });
  if (error) cloudFail(error);
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) throw new CloudError('not-found');
  return { name: String(row.name ?? ''), board: row.board };
}

/* ---------- Shared content (presets; see premium/presets.ts) ---------- */

/** Share a preset (Premium, checked by the server): returns its 6-letter code. */
export async function shareContent(p: { game: string; kind: string; v: number; name: string; data: object }): Promise<string> {
  const sb = await signedIn();
  const { data, error } = await sb.rpc('share_content', { p_game: p.game, p_kind: p.kind, p_version: p.v, p_name: p.name, p_data: p.data });
  if (error) cloudFail(error);
  return String(data);
}

/** A shared row as a preset envelope; its id comes from the code, so loading the same code again updates one copy. */
export const sharedPreset = (code: string, row: { game: unknown; kind: unknown; version: unknown; name: unknown; data: unknown }) => ({
  v: Number(row.version),
  id: `shared-${cleanCode(code)}`,
  game: String(row.game),
  kind: String(row.kind),
  name: String(row.name ?? ''),
  data: row.data,
  updatedAt: Date.now(),
});

/** A shared preset by its code: check it with importPreset before using it. */
export async function fetchContent(code: string) {
  const { data, error } = await db().rpc('get_content', { p_code: cleanCode(code) });
  if (error) cloudFail(error);
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) throw new CloudError('not-found');
  return sharedPreset(code, row);
}

export async function unshareContent(code: string) {
  const { error } = await (await signedIn()).rpc('unshare_content', { p_code: cleanCode(code) });
  if (error) cloudFail(error);
}

/** Report shared content (offensive, spam…) for a person to look at. */
export async function reportContent(code: string, reason: string) {
  const { error } = await (await signedIn()).rpc('report_content', { p_code: cleanCode(code), p_reason: reason.slice(0, 200) });
  if (error) cloudFail(error);
}

/* ---------- Backups ---------- */

/**
 * Tied to this phone's sign-in, never part of a backup (and kept when one is brought in): the
 * sign-in, Cloud Sync's switch, the joined friend code, the joined season, its unsent games,
 * an account merge still to finish, and this phone's private key and seat in rooms (net/seal.ts, net/profile.ts).
 * Another phone is another user on the server; these would point it at the old one's data.
 */
export const PHONE_ONLY = new Set([...Object.values(AUTH_KEYS), 'prost:backup-sync', 'prost:social', 'prost:season', 'prost:season-claimed', 'prost:xp-pending', 'prost:session-finish', 'prost:merge-pending', 'prost:account-sync', 'prost:device', 'prost:sync-restored', 'prost:room-key', 'prost:room-id', 'prost:keyboard-height']);

/** Everything the app keeps on this phone, except what belongs to its sign-in. */
export function collectBackup(storage: Storage = localStorage): Record<string, string> {
  const all: Record<string, string> = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !key.startsWith('prost:') || PHONE_ONLY.has(key)) continue;
    const value = storage.getItem(key);
    if (value != null) all[key] = value;
  }
  return all;
}

/** Put a backup on this phone: its keys replace what's here (the sign-in stays). */
export function applyBackup(data: unknown, storage: Storage = localStorage) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new CloudError('not-found');
  const entries = Object.entries(data).filter(([k, v]) => k.startsWith('prost:') && !PHONE_ONLY.has(k) && typeof v === 'string');
  if (!entries.length) throw new CloudError('not-found');
  const before = Object.entries(collectBackup(storage));
  const put = (all: [string, unknown][]) => {
    for (const key of Object.keys(collectBackup(storage))) storage.removeItem(key);
    for (const [k, v] of all) storage.setItem(k, v as string);
  };
  try {
    put(entries);
  } catch (e) {
    // No room for all of it: what was here comes back.
    put(before);
    throw e;
  }
}

/** Back this phone up: returns the code (a new one each time; the old one stops working). */
export async function backUp(): Promise<string> {
  const sb = await signedIn();
  const { data, error } = await sb.rpc('save_backup', { p_data: collectBackup() });
  if (error) cloudFail(error);
  return String(data);
}

/** Bring a backup onto this phone, then start the app again with it. Not `wanted` any more when it comes (cancelled): nothing happens. */
export async function restore(code: string, wanted: () => boolean = () => true) {
  const { data, error } = await db().rpc('load_backup', { p_code: cleanCode(code) });
  if (!wanted()) return;
  if (error) cloudFail(error);
  if (data == null) throw new CloudError('not-found');
  applyBackup(data);
  syncAfterRestore();
  restart();
}

/** Delete this phone's backup and shared boards from the server. */
export async function deleteMyData() {
  const sb = await signedIn();
  const { error } = await sb.rpc('delete_my_data');
  if (error) cloudFail(error);
}

/** Start the app again (in the store app the app reloads its own copy; a plain reload would fetch the website). */
export function restart() {
  if (isNative) toNative({ type: 'reload' });
  else window.location.reload();
}
