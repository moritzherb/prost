import { cloudFail, CloudError, signedIn } from './cloud';

/*
 * Account sync (supabase/migrations/20261221000000_account_sync.sql): an account's prost: keys on the
 * server, one row each with a revision, so several phones share them without one backup replacing
 * the other. The rules, per kind of key:
 *
 * - Counters (COUNTERS): each phone sends only its own part (`prost:stats@<device>`); every phone
 *   keeps the total. A game counted on one phone is never counted again on another.
 * - `prost:history`: the union of every phone's entries.
 * - Lists of items with ids (presets, people, boards): on a conflict both phones' items are kept.
 * - Everything else: the last change sent wins; a key this phone never synced takes the account's.
 *
 * What comes from the server is kept aside and put in place when the app next starts, before
 * anything is on screen: a running screen would otherwise save its old copy over it. What changed on
 * this phone goes up whenever sync runs; offline, it simply waits (it is found again by comparing).
 * Verified stats and XP are on the server already and are not part of this.
 */

export const COUNTERS = ['prost:stats', 'prost:crew-stats', 'prost:hose-runter:stats'];
const HISTORY = 'prost:history';
const PRESETS = 'prost:presets';
const LEGACY = 'prost:party-legacy';
const HISTORY_MAX = 2000;
const STATE_KEY = 'prost:account-sync';
const DEVICE_KEY = 'prost:device';
/** Set by a backup restore: the restored counters may already be on the server as another phone's part. */
export const RESTORED_KEY = 'prost:sync-restored';

/**
 * A backup was just put on this phone: sync starts over as a new phone (a new device id, so the
 * phone the backup came from keeps its own part), and the restored counters are taken from the
 * server's parts when it has any, instead of being sent again as this phone's.
 */
export function syncAfterRestore(storage: Storage = localStorage) {
  storage.removeItem(STATE_KEY);
  storage.removeItem(DEVICE_KEY);
  storage.setItem(RESTORED_KEY, '1');
}

/**
 * This account's copy on the server is gone (Delete my data): the next sync starts over and sends
 * everything again, of the counters only this phone's own part (as for another account).
 */
export function forgetSynced(storage: Storage = localStorage) {
  const s = loadState(storage);
  if (s) saveState(storage, { ...s, user: '', pending: [] });
}
const MAX_VALUE = 262144;

/** Never synced: the sign-in and other phone-only keys, sync's own state, games in progress. */
export function syncable(key: string, phoneOnly: Set<string>) {
  return key.startsWith('prost:') && !phoneOnly.has(key) && ![STATE_KEY, DEVICE_KEY, RESTORED_KEY].includes(key) && !/^prost:room-keys?$|:(match|game|session|shared|hosted)$|-active$/.test(key) && /^prost:[A-Za-z0-9:._-]{1,70}$/.test(key);
}

interface Row {
  key: string;
  value: string | null;
  rev: number;
}
export interface SyncState {
  user: string;
  since: number;
  /** Revision last seen per server key. */
  revs: Record<string, number>;
  /** Hash of the value last synced per local key (for a counter: of this phone's part). */
  hashes: Record<string, string>;
  /** The other phones' parts of each counter, as last put in place. */
  parts: Record<string, Record<string, string>>;
  /** From the server, waiting for the next start. */
  pending: Row[];
}
const fresh = (user: string): SyncState => ({ user, since: 0, revs: {}, hashes: {}, parts: {}, pending: [] });

/** FNV-1a, enough to notice that a value changed. */
export function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

const parse = (s: string | null | undefined): unknown => {
  try {
    return s == null ? null : JSON.parse(s);
  } catch {
    return null;
  }
};
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Not added up: which game was counted last, the format version, a phone's name for someone. */
const OWN_FIELDS = new Set(['last', 'v', 'name']);

/** a + b, number by number (sign -1: a - b, never below 0). `best` (fewest lost) is the lower of the two. */
export function addCounts(a: unknown, b: unknown, sign: 1 | -1 = 1): unknown {
  if (typeof a === 'number' || typeof b === 'number') {
    const x = typeof a === 'number' ? a : 0;
    const y = typeof b === 'number' ? b : 0;
    return Math.max(0, x + sign * y);
  }
  if (!isObj(a) && !isObj(b)) return a ?? null;
  const A = isObj(a) ? a : {};
  const B = isObj(b) ? b : {};
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(A), ...(sign === 1 ? Object.keys(B) : [])])) {
    if (OWN_FIELDS.has(k)) out[k] = A[k] ?? B[k];
    else if (k === 'best') out[k] = sign === 1 && typeof B[k] === 'number' ? (typeof A[k] === 'number' ? Math.min(A[k] as number, B[k] as number) : B[k]) : (A[k] ?? null);
    else out[k] = addCounts(A[k], B[k], sign);
  }
  return out;
}

const sumParts = (parts: Record<string, string> = {}) => Object.values(parts).reduce<unknown>((t, p) => addCounts(t, parse(p)), {});

/**
 * Two versions of a value, both kept where that makes sense: history as a union (in time order),
 * lists of items with ids by id (the server's item wins for the same id), also the presets in their
 * envelope (premium/presets.ts) and the notes of which old boards stay free (party/boards.ts).
 * Otherwise null: no merge.
 */
export function mergeValues(key: string, local: string, server: string): string | null {
  const l = parse(local);
  const s = parse(server);
  if (key === PRESETS && isObj(l) && isObj(s) && l.v === s.v) {
    const items = mergeValues('', JSON.stringify(l.items), JSON.stringify(s.items));
    return items && JSON.stringify({ ...s, items: JSON.parse(items) });
  }
  if (key === LEGACY && isObj(l) && isObj(s) && [l.boards, l.drafts, s.boards, s.drafts].every(Array.isArray)) {
    const both = (field: string) => [...new Set([...(s[field] as unknown[]), ...(l[field] as unknown[])])];
    return JSON.stringify({ ...s, boards: both('boards'), drafts: both('drafts') });
  }
  if (!Array.isArray(l) || !Array.isArray(s)) return null;
  if (key === HISTORY) {
    const seen = new Map([...s, ...l].map((e) => [JSON.stringify(e), e]));
    return JSON.stringify([...seen.values()].sort((x, y) => (Number((x as { at?: number }).at) || 0) - (Number((y as { at?: number }).at) || 0)).slice(-HISTORY_MAX));
  }
  const id = (e: unknown) => (isObj(e) && (typeof e.id === 'string' || typeof e.id === 'number') ? String(e.id) : null);
  if (![...l, ...s].every((e) => id(e) !== null)) return null;
  const ids = new Set(s.map(id));
  return JSON.stringify([...s, ...l.filter((e) => !ids.has(id(e)))]);
}

function loadState(storage: Storage): SyncState | null {
  const r = parse(storage.getItem(STATE_KEY));
  if (!isObj(r) || typeof r.user !== 'string') return null;
  return {
    user: r.user,
    since: typeof r.since === 'number' ? r.since : 0,
    revs: isObj(r.revs) ? (r.revs as Record<string, number>) : {},
    hashes: isObj(r.hashes) ? (r.hashes as Record<string, string>) : {},
    parts: isObj(r.parts) ? (r.parts as Record<string, Record<string, string>>) : {},
    pending: Array.isArray(r.pending) ? (r.pending as Row[]) : [],
  };
}
const saveState = (storage: Storage, s: SyncState) => storage.setItem(STATE_KEY, JSON.stringify(s));

export function deviceId(storage: Storage = localStorage) {
  let id = storage.getItem(DEVICE_KEY);
  if (!id || !/^[a-z0-9]{8,32}$/.test(id)) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
    storage.setItem(DEVICE_KEY, id);
  }
  return id;
}

/** This phone's own part of a counter: the total less the other phones' parts. */
const ownPart = (storage: Storage, s: SyncState, key: string) => JSON.stringify(addCounts(parse(storage.getItem(key)) ?? {}, sumParts(s.parts[key]), -1));

/**
 * At start, before the first screen: put what came from the server in place. Synchronous and
 * local only. Returns the keys it changed.
 */
export function applyPending(storage: Storage = localStorage): string[] {
  const s = loadState(storage);
  if (!s || !s.pending.length) return [];
  const me = deviceId(storage);
  const restored = storage.getItem(RESTORED_KEY) === '1';
  const changed: string[] = [];
  const left: Row[] = [];
  for (const row of s.pending) {
    try {
      const key = putRow(storage, s, row, me, restored);
      s.revs[row.key] = row.rev;
      if (key) changed.push(key);
    } catch {
      // No room for it now: it waits for the next start, and what is in place already is noted below.
      left.push(row);
    }
  }
  s.pending = left;
  saveState(storage, s);
  if (restored && !left.length) storage.removeItem(RESTORED_KEY);
  return changed;
}

/** One row from the server put in place. The notes in `s` change only after the value is stored. Returns the key it changed. */
function putRow(storage: Storage, s: SyncState, row: Row, me: string, restored: boolean): string | null {
  const at = row.key.indexOf('@');
  if (at > 0) {
    // A counter's part. Ours went up from here; another phone's changes the total, not our part.
    const key = row.key.slice(0, at);
    const device = row.key.slice(at + 1);
    if (!COUNTERS.includes(key) || device === me) return null;
    // After a restore the counters on this phone came from a phone whose part is on the server.
    const own = restored ? '{}' : ownPart(storage, s, key);
    const parts = { ...s.parts[key] };
    if (row.value == null) delete parts[device];
    else parts[device] = row.value;
    // Our own part is untouched (whether it went up is still to be seen by localChanges).
    storage.setItem(key, JSON.stringify(addCounts(parse(own), sumParts(parts))));
    s.parts[key] = parts;
    return key;
  }
  const local = storage.getItem(row.key);
  const known = row.key in s.hashes;
  const localChanged = local !== null ? !known || s.hashes[row.key] !== hash(local) : known;
  // Lists are merged only where this phone has something of its own: else what the other phone deleted would come back.
  const merged = localChanged && local !== null && row.value !== null ? mergeValues(row.key, local, row.value) : null;
  if (merged === null && localChanged && known) return null; // changed here since the last sync: ours goes up next
  const next = merged ?? row.value;
  if (next === null) storage.removeItem(row.key);
  else storage.setItem(row.key, next);
  // Hash of the server's copy: if the merge added anything, it goes up next.
  if (row.value === null) delete s.hashes[row.key];
  else s.hashes[row.key] = hash(row.value);
  return row.key;
}

/** What changed on this phone since it last synced: [server key, value or null, local key, hash]. */
export function localChanges(storage: Storage, s: SyncState, phoneOnly: Set<string>, me: string) {
  const out: { key: string; value: string | null; local: string; hash: string | null }[] = [];
  const waiting = new Set(s.pending.map((r) => r.key.split('@')[0]));
  const keys = new Set<string>(Object.keys(s.hashes));
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && syncable(k, phoneOnly)) keys.add(k);
  }
  for (const local of keys) {
    if (waiting.has(local) || !syncable(local, phoneOnly)) continue;
    const counter = COUNTERS.includes(local);
    const raw = storage.getItem(local);
    const value = counter && raw !== null ? ownPart(storage, s, local) : raw;
    const h = value === null ? null : hash(value);
    if (h === (s.hashes[local] ?? null)) continue;
    // shortcut: a value over 256 KB (a party board full of photos) stays on this phone; the backup still has it.
    if (value !== null && value.length > MAX_VALUE) continue;
    out.push({ key: counter ? `${local}@${me}` : local, value, local, hash: h });
  }
  return out;
}

let running: Promise<boolean> | null = null;
/** No account on this phone (sync_pull said so): the backup code stays the way, until the user changes. */
let guestUser: string | null = null;

/**
 * Sync this account now: fetch what changed (kept for the next start), send what changed here.
 * False when this phone is not signed in to an account (a guest keeps the backup code).
 */
export function accountSyncNow(phoneOnly: Set<string>, storage: Storage = localStorage): Promise<boolean> {
  running ??= (async () => {
    try {
      const sb = await signedIn();
      const user = (await sb.auth.getSession()).data.session?.user;
      if (!user || user.is_anonymous || guestUser === user.id) return false;
      let s = loadState(storage);
      // Damaged notes: which counts are this phone's own isn't known any more, as after a restore.
      if (!s && storage.getItem(STATE_KEY) !== null) syncAfterRestore(storage);
      // Another user than last time: start over, keeping only this phone's own counts (the other
      // account's phones' parts are not this account's).
      if (s && s.user !== user.id) for (const key of COUNTERS) if (storage.getItem(key) !== null) storage.setItem(key, ownPart(storage, s, key));
      if (!s || s.user !== user.id) s = fresh(user.id);
      const full = s.since === 0;
      const pulled = await sb.rpc('sync_pull', { p_since: s.since });
      if (pulled.error) {
        if (pulled.error.code === 'P0003') return ((guestUser = user.id), false);
        cloudFail(pulled.error);
      }
      const rows = (Array.isArray(pulled.data) ? (pulled.data as Row[]) : []).filter((r) => typeof r.key === 'string' && typeof r.rev === 'number');
      const byKey = new Map(s.pending.map((r) => [r.key, r]));
      // What this phone sent itself comes back too: nothing new, and waiting for it would hold back its next change.
      for (const r of rows) if (s.revs[r.key] !== r.rev) byKey.set(r.key, { key: r.key, value: typeof r.value === 'string' ? r.value : null, rev: r.rev });
      s.pending = [...byKey.values()];
      s.since = rows.reduce((m, r) => Math.max(m, r.rev), s.since);
      saveState(storage, s);
      // A restored phone whose counters have no parts on the server (a guest's backup): they are its own.
      if (full && !rows.some((r) => COUNTERS.includes(r.key.split('@')[0]) && r.key.includes('@'))) storage.removeItem(RESTORED_KEY);

      const me = deviceId(storage);
      const changes = localChanges(storage, s, phoneOnly, me);
      for (let i = 0; i < changes.length; i += 100) {
        const batch = changes.slice(i, i + 100);
        const { data, error } = await sb.rpc('sync_push', { p_changes: batch.map((c) => ({ key: c.key, value: c.value, base: s.revs[c.key] ?? 0 })) });
        if (error) cloudFail(error);
        for (const r of Array.isArray(data) ? (data as (Row & { ok: boolean })[]) : []) {
          const c = batch.find((x) => x.key === r.key);
          if (!c) continue;
          if (r.ok) {
            s.revs[r.key] = r.rev;
            if (c.hash === null) delete s.hashes[c.local];
            else s.hashes[c.local] = c.hash;
          } else s.pending.push({ key: r.key, value: typeof r.value === 'string' ? r.value : null, rev: r.rev });
        }
      }
      saveState(storage, s);
      return true;
    } catch (e) {
      if (e instanceof CloudError) throw e;
      throw new CloudError('failed');
    } finally {
      running = null;
    }
  })();
  return running;
}
