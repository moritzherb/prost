import { beforeEach, describe, expect, it, vi } from 'vitest';

/* The automatic guest (cloud.ts signedIn): one per installation, and never in place of an account. */

vi.stubEnv('VITE_SUPABASE_URL', 'http://fake.supabase.test');
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'key');

const store = new Map<string, string>();
const auth = {
  made: 0,
  error: null as { name: string } | null,
  signUpError: null as { status: number } | null,
  getSession: async () => ({ data: { session: !auth.error && store.has('prost:cloud-auth') ? { user: { id: 'u' } } : null }, error: auth.error }),
  signInAnonymously: async () => {
    await new Promise((r) => setTimeout(r, 5));
    if (auth.signUpError) return { error: auth.signUpError };
    auth.made++;
    store.set('prost:cloud-auth', '"guest"');
    return { error: null };
  },
};
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth }) }));

beforeEach(() => {
  store.clear();
  auth.made = 0;
  auth.error = null;
  auth.signUpError = null;
  vi.unstubAllGlobals();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  vi.resetModules();
});

describe('the automatic guest', () => {
  it('is made once for calls at the same time, and not again after', async () => {
    const { signedIn } = await import('./cloud');
    await Promise.all([signedIn(), signedIn(), signedIn()]);
    await signedIn();
    expect(auth.made).toBe(1);
  });

  it('is made once for two tabs starting together', async () => {
    let queue: Promise<unknown> = Promise.resolve();
    vi.stubGlobal('navigator', { onLine: true, locks: { request: (_: string, fn: () => Promise<unknown>) => (queue = queue.then(fn)) } });
    const one = await import('./cloud');
    vi.resetModules();
    const two = await import('./cloud');
    await Promise.all([one.signedIn(), two.signedIn()]);
    expect(auth.made).toBe(1);
  });

  it('never replaces a kept sign-in that just can’t be refreshed now', async () => {
    store.set('prost:cloud-auth', '"account"');
    auth.error = { name: 'AuthRetryableFetchError' };
    const { signedIn } = await import('./cloud');
    await expect(signedIn()).rejects.toMatchObject({ kind: 'failed' });
    expect(auth.made).toBe(0);
    expect(store.get('prost:cloud-auth')).toBe('"account"');
  });

  it('is made when the kept sign-in is gone for good (the library drops it)', async () => {
    auth.error = { name: 'AuthApiError' };
    const { signedIn } = await import('./cloud');
    await signedIn();
    expect(auth.made).toBe(1);
  });

  it('can be made later when the server refuses it now (too many sign-ins from one address)', async () => {
    auth.signUpError = { status: 429 };
    const { signedIn } = await import('./cloud');
    await expect(signedIn()).rejects.toMatchObject({ kind: 'failed' });
    auth.signUpError = null;
    await signedIn();
    expect(auth.made).toBe(1);
  });
});
