import { useSyncExternalStore } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { onNative, toNative, type FromNative } from '../lib/native';
import { load, save } from '../lib/storage';
import { getEntitlements } from '../premium/store';
import { forgetProgress } from '../progress/season';
import { flushFinishes } from '../progress/sessions';
import { setSyncOn, syncBeforeLeaving } from './backupSync';
import { captcha, captchaDown } from './captcha';
import { alreadySignedIn, cloudOn, keptUser, restart, signedIn } from './cloud';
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
  | 'cancelled'
  | 'identity-taken'
  | 'captcha'
  | 'captcha-down'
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
  if (captchaDown(error)) throw new AccountError('captcha-down');
  if (code === '23505') throw new AccountError('taken');
  if (code === '22023') throw new AccountError('bad-name');
  if (code === '55000') throw new AccountError('too-soon');
  throw new AccountError('failed');
}

/**
 * The CAPTCHA for one sign-in call the player asked for (nothing while it is off). Supabase wants it for
 * codes, recovery and passwords, not for Apple, Google, a code typed in or a refresh (docs/CAPTCHA.md).
 */
const check = () =>
  captcha(true).catch((e: Error) => {
    throw new AccountError(globalThis.navigator?.onLine === false ? 'offline' : e.message === 'unanswered' ? 'captcha' : 'captcha-down');
  });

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
  /** Ways to sign in this account has: 'email', 'apple', 'google'. */
  providers: string[];
}

const GUEST: Account = { signedIn: false, permanent: false, email: null, pendingEmail: null, username: null, changeableAt: null, providers: [] };
// Known from the first picture on (the phone keeps who is signed in); the server says the rest (refreshAccount).
const kept = keptUser();
let state: Account = kept && !kept.is_anonymous ? { ...GUEST, signedIn: true, permanent: true, email: kept.email || null } : GUEST;
const listeners = new Set<() => void>();
const set = (next: Account) => {
  state = next;
  listeners.forEach((l) => l());
};
const snapshot = () => state;
export const useAccount = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), snapshot, snapshot);

/** The server didn't say who this is (offline, busy, down), as against "nobody": no sign-in, or one that is gone there. */
const unanswered = (error: { status?: number } | null) => !!error && ![400, 401, 403, 404].includes(error.status ?? 0);

/** This phone's user on the server. Throws without an answer: taken for "no guest", a guest's data would be left behind. */
async function userOf(sb: SupabaseClient) {
  const { data, error } = await sb.auth.getUser();
  if (unanswered(error)) accountFail(error);
  return data.user;
}

/** Re-read who this phone is. Never makes a user: a phone that has none stays a guest without one. */
export async function refreshAccount(sb?: SupabaseClient | null): Promise<Account> {
  const client = sb ?? (await alreadySignedIn());
  const asked = client && (await client.auth.getUser());
  // Without an answer an account stays shown as that account, not as a guest.
  const user = !asked || unanswered(asked.error) ? keptUser() : asked.data.user;
  if (!user) return (set(GUEST), GUEST);
  const permanent = !user.is_anonymous;
  let username: string | null = null;
  let changeableAt: string | null = null;
  if (permanent) {
    const { data, error } = client ? await client.rpc('account_me') : { data: null, error: true };
    // Not answered (offline): the name known so far, not "none".
    const me = (error ? { username: state.username, changeable_at: state.changeableAt } : (data ?? {})) as { username?: string | null; changeable_at?: string | null };
    username = me.username ?? null;
    changeableAt = me.changeable_at && Date.parse(me.changeable_at) > Date.now() ? me.changeable_at : null;
  }
  const providers = [...new Set((user.identities ?? []).map((i) => i.provider).filter((p) => p !== 'anonymous'))];
  const next = { signedIn: true, permanent, email: user.email || null, pendingEmail: user.new_email || null, username, changeableAt, providers };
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
  const sb = await signedIn(check);
  const user = await userOf(sb);
  if (user?.is_anonymous) {
    const { error } = await sb.auth.updateUser({ email });
    if (!error) return { email, flow: 'upgrade' };
    if (error.code !== 'email_exists' && error.code !== 'user_already_exists') accountFail(error);
  }
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, ...(await check()) } });
  if (error) accountFail(error);
  return { email, flow: 'sign-in' };
}

/** A code for a forgotten password; once it comes back the phone is signed in and sets a new one. */
export async function sendRecovery(typed: string): Promise<Pending> {
  const email = cleanEmail(typed);
  if (!looksLikeEmail(email)) throw new AccountError('bad-email');
  const sb = await signedIn(check);
  const { error } = await sb.auth.resetPasswordForEmail(email, await check());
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
  const sb = await signedIn(check);
  const options = await check();
  await (await switchAccount(sb, () => sb.auth.signInWithPassword({ email, password, options })))();
}

export const PASSWORD_MIN = 8;

/** Set or change the account's password (optional: a code always works too). */
export async function setPassword(password: string) {
  if (password.length < PASSWORD_MIN) throw new AccountError('weak-password');
  const sb = await signedIn();
  const { error } = await sb.auth.updateUser({ password });
  if (error) accountFail(error);
}

/* ---------- Apple and Google (store app only) ---------- */

export type Provider = 'apple' | 'google';

/** What the store app offers on this phone (nothing in a browser). */
let offered = { apple: false, google: false };
export const providersOffered = () => offered;
let waiting: { provider: Provider; done: (msg: Extract<FromNative, { type: 'sign-in' }>) => void } | null = null;
onNative((msg) => {
  if (msg.type === 'sign-in-options') offered = { apple: msg.apple === true, google: msg.google === true };
  if (msg.type === 'sign-in' && waiting?.provider === msg.provider) waiting.done(msg);
});

const hex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Ask the store app for the provider's ID token (and Apple's one-time code). Apple gets the hash of a fresh nonce; Supabase gets the raw value. */
async function providerToken(provider: Provider) {
  const raw = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hashed = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)));
  const reply = await new Promise<Extract<FromNative, { type: 'sign-in' }>>((resolve) => {
    const timer = setTimeout(() => resolve({ type: 'sign-in', provider, result: 'error' }), 180_000);
    waiting = {
      provider,
      done: (msg) => {
        clearTimeout(timer);
        waiting = null;
        resolve(msg);
      },
    };
    toNative({ type: 'sign-in', provider, ...(provider === 'apple' ? { nonce: hashed } : {}) });
  });
  if (reply.result === 'cancelled') throw new AccountError('cancelled');
  if (reply.result !== 'ok' || typeof reply.token !== 'string') throw new AccountError('failed');
  return { credentials: { provider, token: reply.token, ...(provider === 'apple' ? { nonce: raw } : {}) }, code: reply.code };
}

/**
 * Continue with Apple or Google. The identity is linked to this phone's user first (a guest becomes
 * the account, same id; an account gains a way to sign in). If that Apple or Google account already
 * belongs to another prost account, a guest signs in to it and its data moves over; an account is
 * told the identity is taken.
 */
export async function providerSignIn(provider: Provider): Promise<'linked' | 'switched'> {
  const { credentials } = await providerToken(provider);
  const sb = await signedIn(check);
  const user = await userOf(sb);
  const { error } = await sb.auth.linkIdentity(credentials);
  if (!error) {
    await refreshAccount(sb);
    return 'linked';
  }
  if (error.code !== 'identity_already_exists') accountFail(error);
  if (!user?.is_anonymous) throw new AccountError('identity-taken');
  await (await switchAccount(sb, () => sb.auth.signInWithIdToken(credentials)))();
  return 'switched';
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

/** Started once with the app: a merge left over is finished now, or once there is a connection (its ticket lasts minutes). */
export function watchMerge() {
  const go = () => void resumeMerge();
  go();
  window.addEventListener('online', go);
  return () => window.removeEventListener('online', go);
}

/**
 * Sign in as another user. A guest's server data follows: the ticket is made while still the guest
 * (the only moment the guest can prove it is the guest), the sign-in runs, then the ticket is
 * redeemed as the account. No ticket, no sign-in: a guest is never left behind with its data.
 * Returns the last step (forget the old user, tell the store app, start again), run by the caller.
 */
async function switchAccount(sb: SupabaseClient, signIn: () => Promise<{ error: { code?: string; message?: string; status?: number } | null }>) {
  // A finished game still to report belongs to the user leaving.
  await flushFinishes();
  const before = await userOf(sb);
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

/** Bought in the store: what Dice Coins or a season gave moves with the account, and a restore can ask for the store password. */
const hadPurchases = () => [...getEntitlements()].some((e) => !/^(shop|season)_item:/.test(e));

/**
 * This phone now belongs to another user: what it remembered about the old one goes (joined friend
 * profile, season cache, unsent sessions, the backup switch), the store app buys as the new user,
 * and the app starts again so every screen reads the new user. With `restore`, the store receipt
 * follows the guest's data to the account (RevenueCat's transfer on restore).
 * `last`: in place of starting again, when there is something to say first.
 */
async function userChanged(userId: string | null, restore: boolean, last = restart) {
  forgetJoined();
  forgetProgress();
  setSyncOn(false);
  if (userId) toNative({ type: 'identity', userId });
  if (restore) toNative({ type: 'restore' });
  last();
}

/* ---------- Signing out, deleting ---------- */

/** The guest this phone goes on as. None now (offline): the next game makes it, and leaving is finished all the same. */
const nextGuest = (check: Awaited<ReturnType<typeof captcha>>) =>
  signedIn(async () => check).then(async (sb) => (await sb.auth.getUser()).data.user?.id ?? null, () => null);

/**
 * Sign out on this phone only (other phones stay signed in). The phone continues as a new guest.
 * `clear`: also remove everything this phone keeps (a shared phone); otherwise it stays and joins
 * whichever account signs in next.
 */
export async function signOut(clear: boolean, storage: Storage = localStorage) {
  const sb = await signedIn();
  // For the guest that follows, while it can still be called off.
  const next = await check();
  await flushFinishes();
  await syncBeforeLeaving();
  await sb.auth.signOut({ scope: 'local' });
  if (clear) {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (key?.startsWith('prost:')) storage.removeItem(key);
    }
  }
  await userChanged(await nextGuest(next), false);
}

/**
 * Delete the account and everything in it on the server (Edge Function delete-account). What's on
 * this phone stays. An account with Apple's sign-in asks Apple once more first (iPhone app only): the
 * server needs a fresh one-time code to end prost's access there. Closing Apple's sheet stops the
 * deletion ('cancelled'); `withoutApple` then goes on without it. Anything else that fails at Apple
 * never stops it. The app starts again at the end, except when Apple still lists prost: then the
 * caller says so and runs the step it gets back.
 */
export async function deleteAccount(confirm: string, withoutApple = false): Promise<(() => void) | null> {
  const sb = await signedIn();
  const apple = !!(await userOf(sb))?.identities?.some((i) => i.provider === 'apple');
  let code: string | undefined;
  if (apple && offered.apple && !withoutApple) {
    code = await providerToken('apple').then(
      (r) => r.code,
      (e) => {
        if (e instanceof AccountError && e.kind === 'cancelled') throw e;
        return undefined;
      },
    );
  }
  const next = await check();
  const { data, error } = await sb.functions.invoke('delete-account', { method: 'POST', body: { confirm: confirm.trim(), ...(code ? { apple: code } : {}) } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    // The username may be gone (Delete my data, or only the sign-in left): the server then takes the e-mail.
    await refreshAccount(sb).catch(() => {});
    if (status === 403) throw new AccountError('mismatch');
    accountFail(error as { message?: string });
  }
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  const guest = await nextGuest(next);
  const left = apple && (data as { apple?: unknown } | null)?.apple !== 'revoked';
  await userChanged(guest, false, left ? () => {} : restart);
  return left ? restart : null;
}

export const accountOn = cloudOn;
