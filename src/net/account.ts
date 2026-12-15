import { useSyncExternalStore } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { toNative } from '../lib/native';
import { load, save } from '../lib/storage';
import { getEntitlements } from '../premium/store';
import { forgetProgress } from '../progress/season';
import { setSyncOn } from './backupSync';
import { alreadySignedIn, cloudOn, restart, signedIn } from './cloud';
import { forgetJoined } from './social';

/*
 * Accounts (docs/PHASE4_ACCOUNTS.md). Every phone starts as an anonymous user. Adding an e-mail
 * turns that user into an account in place: same id, so purchases, verified games, XP, friends and
 * backups all stay. If the e-mail already belongs to an account (made on another phone), the phone
 * signs in to it instead and the guest's server data is moved over (account_merge). Codes, not
 * links: a link would open the browser and miss the store app's session.
 */

export type AccountErrorKind =
  | 'offline'
  | 'bad-email'
  | 'bad-code'
  | 'no-account'
  | 'wrong-password'
  | 'weak-password'
  | 'same-password'
  | 'reauth'
  | 'too-many'
  | 'taken'
  | 'bad-name'
  | 'too-soon'
  | 'mismatch'
  | 'failed';

export class AccountError extends Error {
  constructor(readonly kind: AccountErrorKind) {
    super(kind);
  }
}

/** An auth or database error as one of the kinds the account screens explain. */
export function accountFail(error: { code?: string; message?: string; status?: number } | null | undefined): never {
  const code = error?.code ?? '';
  if (globalThis.navigator?.onLine === false || /fetch|network/i.test(error?.message ?? '')) throw new AccountError('offline');
  if (code === 'otp_expired' || code === 'P0002') throw new AccountError('bad-code');
  if (code === 'invalid_credentials') throw new AccountError('wrong-password');
  if (code === 'weak_password') throw new AccountError('weak-password');
  if (code === 'same_password') throw new AccountError('same-password');
  if (code === 'reauthentication_needed' || code === 'reauthentication_not_valid') throw new AccountError('reauth');
  if (code === 'otp_disabled' || code === 'user_not_found') throw new AccountError('no-account');
  if (code === 'email_address_invalid' || code === 'validation_failed' || code === 'email_address_not_authorized') throw new AccountError('bad-email');
  if (code.startsWith('over_') || code === '54000' || error?.status === 429) throw new AccountError('too-many');
  if (code === '23505') throw new AccountError('taken');
  if (code === '22023') throw new AccountError('bad-name');
  if (code === '55000') throw new AccountError('too-soon');
  throw new AccountError('failed');
}

/* ---------- State ---------- */

export interface Account {
  /** Signed in at all (a phone that never used the backend has no user yet). */
  signedIn: boolean;
  /** An account (e-mail, Apple or Google), not a guest. */
  permanent: boolean;
  email: string | null;
  /** An e-mail waiting for its code (an upgrade in progress). */
  pendingEmail: string | null;
  username: string | null;
  /** When the username may change again (ISO time), null when it may now or there is none. */
  changeableAt: string | null;
}

const GUEST: Account = { signedIn: false, permanent: false, email: null, pendingEmail: null, username: null, changeableAt: null };
let state: Account = GUEST;
const listeners = new Set<() => void>();
const set = (next: Account) => {
  state = next;
  listeners.forEach((l) => l());
};
const snapshot = () => state;
export const useAccount = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), snapshot, snapshot);

/** Re-read who this phone is. Never makes a user: a phone that has none stays a guest without one. */
export async function refreshAccount(sb?: SupabaseClient | null): Promise<Account> {
  const client = sb ?? (await alreadySignedIn());
  if (!client) return (set(GUEST), GUEST);
  const user = (await client.auth.getUser()).data.user;
  if (!user) return (set(GUEST), GUEST);
  const permanent = !user.is_anonymous;
  let username: string | null = null;
  let changeableAt: string | null = null;
  if (permanent) {
    const { data } = await client.rpc('account_me');
    const me = (data ?? {}) as { username?: string | null; changeable_at?: string | null };
    username = me.username ?? null;
    changeableAt = me.changeable_at && Date.parse(me.changeable_at) > Date.now() ? me.changeable_at : null;
  }
  const next = { signedIn: true, permanent, email: user.email || null, pendingEmail: user.new_email || null, username, changeableAt };
  set(next);
  return next;
}

/* ---------- E-mail: codes, password, recovery ---------- */

/** What the code sheet is waiting for: which e-mail, and what the code will do. */
export interface Pending {
  email: string;
  /** upgrade: this guest becomes the account. sign-in: an account that exists already. recovery: a forgotten password. */
  flow: 'upgrade' | 'sign-in' | 'recovery';
}

export const cleanEmail = (typed: string) => typed.trim().toLowerCase();
export const looksLikeEmail = (typed: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail(typed));

/**
 * Send a six-digit code. A guest's e-mail becomes its own (upgrade); an e-mail that already has an
 * account gets a sign-in code instead, and its data is merged when the code comes back.
 */
export async function sendCode(typed: string): Promise<Pending> {
  const email = cleanEmail(typed);
  if (!looksLikeEmail(email)) throw new AccountError('bad-email');
  const sb = await signedIn();
  const user = (await sb.auth.getUser()).data.user;
  if (user?.is_anonymous) {
    const { error } = await sb.auth.updateUser({ email });
    if (!error) return { email, flow: 'upgrade' };
    if (error.code !== 'email_exists' && error.code !== 'user_already_exists') accountFail(error);
  }
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (error) accountFail(error);
  return { email, flow: 'sign-in' };
}

/** A code for a forgotten password; once it comes back the phone is signed in and sets a new one. */
export async function sendRecovery(typed: string): Promise<Pending> {
  const email = cleanEmail(typed);
  if (!looksLikeEmail(email)) throw new AccountError('bad-email');
  const sb = await signedIn();
  const { error } = await sb.auth.resetPasswordForEmail(email);
  if (error) accountFail(error);
  return { email, flow: 'recovery' };
}

export const cleanOtp = (typed: string) => typed.replace(/\D/g, '').slice(0, 10);

/**
 * The code from the e-mail. 'upgraded': same user, now an account. 'switched': signed in to another
 * account (the app restarts). 'recovered': signed in to the account whose password was forgotten;
 * the app restarts once finishRecovery has set the new password (or was skipped).
 */
export async function verifyCode(p: Pending, typed: string): Promise<'upgraded' | 'switched' | 'recovered'> {
  const token = cleanOtp(typed);
  if (token.length < 6) throw new AccountError('bad-code');
  const sb = await signedIn();
  if (p.flow === 'upgrade') {
    const { error } = await sb.auth.verifyOtp({ email: p.email, token, type: 'email_change' });
    if (error) accountFail(error);
    await refreshAccount(sb);
    return 'upgraded';
  }
  const done = await switchAccount(sb, () => sb.auth.verifyOtp({ email: p.email, token, type: p.flow === 'recovery' ? 'recovery' : 'email' }));
  if (p.flow === 'recovery') {
    recovered = done;
    return 'recovered';
  }
  await done();
  return 'switched';
}

let recovered: (() => Promise<void>) | null = null;

/** After a recovery code: set the new password (or skip with null), then start again as the account. */
export async function finishRecovery(password: string | null) {
  if (password != null) await setPassword(password);
  const done = recovered;
  recovered = null;
  await done?.();
}

/** Sign in to an existing account with its password (the guest's data moves to it). */
export async function signInWithPassword(typed: string, password: string) {
  const email = cleanEmail(typed);
  if (!looksLikeEmail(email)) throw new AccountError('bad-email');
  const sb = await signedIn();
  await (await switchAccount(sb, () => sb.auth.signInWithPassword({ email, password })))();
}

export const PASSWORD_MIN = 8;

/** Set or change the account's password (optional: a code always works too). */
export async function setPassword(password: string) {
  if (password.length < PASSWORD_MIN) throw new AccountError('weak-password');
  const sb = await signedIn();
  const { error } = await sb.auth.updateUser({ password });
  if (error) accountFail(error);
}

/* ---------- Usernames ---------- */

export const USERNAME = /^[A-Za-z0-9_.]{3,20}$/;
export const cleanUsername = (typed: string) => typed.trim();

export async function usernameAvailable(typed: string): Promise<boolean> {
  const name = cleanUsername(typed);
  if (!USERNAME.test(name)) return false;
  const { data, error } = await (await signedIn()).rpc('account_username_available', { p_name: name });
  if (error) accountFail(error);
  return data === true;
}

export async function setUsername(typed: string) {
  const name = cleanUsername(typed);
  if (!USERNAME.test(name)) throw new AccountError('bad-name');
  const sb = await signedIn();
  const { error } = await sb.rpc('account_set_username', { p_name: name });
  if (error) accountFail(error);
  await refreshAccount(sb);
}

/* ---------- Moving to another user ---------- */

/** A merge whose sign-in worked but whose move didn't (offline at the wrong moment): tried again on the next start. */
const MERGE_KEY = 'merge-pending';
const TICKET_MS = 14 * 60_000;
const dropMerge = () => {
  try {
    localStorage.removeItem(`prost:${MERGE_KEY}`);
  } catch {
    // Storage blocked: nothing was kept either.
  }
};

async function redeem(sb: SupabaseClient, ticket: string) {
  const { error } = await sb.rpc('account_merge', { p_ticket: ticket });
  if (!error || error.code === 'P0002') return dropMerge();
  throw error;
}

/** Retry a merge left over from the last start, while its ticket still works. */
export async function resumeMerge() {
  const left = load<{ ticket?: unknown; until?: unknown } | null>(MERGE_KEY, null);
  if (!left || typeof left.ticket !== 'string' || typeof left.until !== 'number') return;
  if (left.until < Date.now()) return dropMerge();
  const sb = await alreadySignedIn();
  if (sb) await redeem(sb, left.ticket).catch(() => {});
}

/**
 * Sign in as another user. A guest's server data follows: the ticket is made while still the guest
 * (the only moment the guest can prove it is the guest), the sign-in runs, then the ticket is
 * redeemed as the account. No ticket, no sign-in: a guest is never left behind with its data.
 * Returns the last step (forget the old user, tell the store app, start again), run by the caller.
 */
async function switchAccount(sb: SupabaseClient, signIn: () => Promise<{ error: { code?: string; message?: string; status?: number } | null }>) {
  const before = (await sb.auth.getUser()).data.user;
  let ticket: string | null = null;
  if (before?.is_anonymous) {
    const { data, error } = await sb.rpc('account_merge_ticket');
    if (error) accountFail(error);
    ticket = String(data);
  }
  const { error } = await signIn();
  if (error) accountFail(error);
  if (ticket) {
    save(MERGE_KEY, { ticket, until: Date.now() + TICKET_MS });
    await redeem(sb, ticket).catch(() => {});
  }
  const after = (await sb.auth.getUser()).data.user;
  const restore = ticket != null && hadPurchases();
  return () => userChanged(after?.id ?? null, restore);
}

const hadPurchases = () => getEntitlements().size > 0;

/**
 * This phone now belongs to another user: what it remembered about the old one goes (joined friend
 * profile, season cache, unsent sessions, the backup switch), the store app buys as the new user,
 * and the app starts again so every screen reads the new user. With `restore`, the store receipt
 * follows the guest's data to the account (RevenueCat's transfer on restore).
 */
async function userChanged(userId: string | null, restore: boolean) {
  forgetJoined();
  forgetProgress();
  setSyncOn(false);
  if (userId) toNative({ type: 'identity', userId });
  if (restore) toNative({ type: 'restore' });
  restart();
}

/* ---------- Signing out, deleting ---------- */

/**
 * Sign out on this phone only (other phones stay signed in). The phone continues as a new guest.
 * `clear`: also remove everything this phone keeps (a shared phone); otherwise it stays and joins
 * whichever account signs in next.
 */
export async function signOut(clear: boolean, storage: Storage = localStorage) {
  const sb = await signedIn();
  await sb.auth.signOut({ scope: 'local' });
  if (clear) {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (key?.startsWith('prost:')) storage.removeItem(key);
    }
  }
  const fresh = await signedIn();
  await userChanged((await fresh.auth.getUser()).data.user?.id ?? null, false);
}

/** Delete the account and everything in it on the server (Edge Function delete-account). What's on this phone stays. */
export async function deleteAccount(confirm: string) {
  const sb = await signedIn();
  const { error } = await sb.functions.invoke('delete-account', { method: 'POST', body: { confirm: confirm.trim() } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 403) throw new AccountError('mismatch');
    accountFail(error as { message?: string });
  }
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  const fresh = await signedIn();
  await userChanged((await fresh.auth.getUser()).data.user?.id ?? null, false);
}

export const accountOn = cloudOn;
