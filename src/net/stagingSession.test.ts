import { beforeEach, describe, expect, it, vi } from 'vitest';
import eas from '../../mobile/eas.json';

/*
 * The staging app and the store app have the same app id, so one replaces the other on a phone and may
 * find its data. A sign-in of one server must never be used, changed or passed on by the other. The
 * real Supabase client on a browser's storage; only the network is made up.
 */
const PRODUCTION = 'https://tjvbycnhkilhvvgmnfki.supabase.co';
const STAGING = eas.build.preview.env.VITE_SUPABASE_URL;
const KEY = { [PRODUCTION]: 'prost:cloud-auth', [STAGING]: 'prost:cloud-auth-staging' };

const store = new Map<string, string>();
const storage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
} as Storage;

const session = (id: string) => ({
  access_token: `e30.${btoa(JSON.stringify({ sub: id, exp: 4102444800 }))}.c2ln`,
  refresh_token: `refresh-${id}`,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 4102444800,
  user: { id, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-22T00:00:00Z', is_anonymous: true },
});
const calls: { url: string; body: string }[] = [];

/** The app as built for this server, started on the same phone. */
const app = (url: string) => {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', url);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_test');
  return import('./cloud');
};

beforeEach(() => {
  store.clear();
  calls.length = 0;
  vi.stubGlobal('localStorage', storage);
  // Supabase keeps a sign-in in localStorage only where it finds a page.
  vi.stubGlobal('window', { addEventListener: () => {}, location: { href: 'https://app.test/' } });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {} });
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: String(init?.body ?? '') });
    return new Response(JSON.stringify(session('new-guest')), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});

describe('sign-ins of staging and production on one phone', () => {
  it("keeps production's key, so that nobody is signed out", async () => {
    store.set('prost:cloud-auth', JSON.stringify(session('player')));
    expect(await (await app(PRODUCTION)).cloudUserId()).toBe('player');
    expect(calls).toEqual([]);
  });

  it.each([
    ['staging', STAGING, PRODUCTION],
    ['production', PRODUCTION, STAGING],
  ])('%s neither uses nor changes the sign-in of the other', async (_name, here, other) => {
    const theirs = JSON.stringify(session('their-player'));
    store.set(KEY[other], theirs);
    const cloud = await app(here);
    expect(await cloud.alreadySignedIn()).toBeNull();
    expect(await cloud.cloudUserId()).toBe('new-guest');
    expect(store.get(KEY[other])).toBe(theirs);
    expect(JSON.parse(store.get(KEY[here])!).user.id).toBe('new-guest');
    expect(calls.every((c) => c.url.startsWith(here) && !c.body.includes('their-player'))).toBe(true);
    // Back in the other app: still its own player.
    expect(await (await app(other)).cloudUserId()).toBe('their-player');
  });

  it.each([STAGING, PRODUCTION])('%s puts neither sign-in into a backup or the account sync', async (here) => {
    const { collectBackup, PHONE_ONLY } = await app(here);
    const { syncable } = await import('./accountSync');
    for (const k of Object.values(KEY)) store.set(k, 'token');
    store.set('prost:players', '[1]');
    expect(collectBackup(storage)).toEqual({ 'prost:players': '[1]' });
    for (const k of Object.values(KEY)) expect(syncable(k, PHONE_ONLY)).toBe(false);
  });
});

describe('a kept sign-in the server can’t confirm now', () => {
  const account = (over: object = {}) => {
    const s = session('player');
    return JSON.stringify({ ...s, expires_at: 1, user: { ...s.user, is_anonymous: false, email: 'a@example.com' }, ...over });
  };
  const answers = (answer: () => Promise<Response>) => vi.stubGlobal('fetch', async (url: string | URL) => (calls.push({ url: String(url), body: '' }), answer()));
  const json = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  /** The client tries a refresh again for half a minute. */
  const patiently = async <T>(work: Promise<T>) => {
    const done = work.finally(() => (over = true));
    let over = false;
    for (let i = 0; i < 100 && !over; i++) await vi.advanceTimersByTimeAsync(1000);
    return done;
  };

  it.each([
    ['without a connection', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['while the server is down', async () => json(503, { message: 'down' })],
  ])('stays, and is shown as that account %s', async (_when, answer) => {
    vi.useFakeTimers();
    store.set('prost:cloud-auth', account());
    answers(answer);
    const cloud = await app(PRODUCTION);
    const { refreshAccount } = await import('./account');
    expect(await patiently(cloud.cloudUserId())).toBeNull();
    expect(await patiently(refreshAccount())).toMatchObject({ signedIn: true, permanent: true, email: 'a@example.com' });
    expect(store.get('prost:cloud-auth')).toBe(account());
    expect(calls.some((c) => c.url.includes('/signup'))).toBe(false);
    vi.useRealTimers();
  });

  it('is given up only when the server refuses it, or when it can’t be read at all', async () => {
    store.set('prost:cloud-auth', account());
    answers(async () => (calls.at(-1)!.url.includes('/signup') ? json(200, session('new-guest')) : json(400, { code: 'refresh_token_not_found', message: 'Invalid Refresh Token' })));
    expect(await (await app(PRODUCTION)).cloudUserId()).toBe('new-guest');
    for (const damaged of ['{"access_to', '"text"', '{}', 'null']) {
      store.set('prost:cloud-auth', damaged);
      expect(await (await app(PRODUCTION)).cloudUserId(), damaged).toBe('new-guest');
    }
  });
});
