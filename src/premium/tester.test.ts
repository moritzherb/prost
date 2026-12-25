import { afterEach, describe, expect, it, vi } from 'vitest';
import { has } from './store';
import { setTesterPremium, testerPremium } from './tester';

const fake = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('tester Premium (temporary)', () => {
  it('turns Premium on and off and remembers it', () => {
    const s = fake();
    setTesterPremium(true, s);
    expect(has('premium')).toBe(true);
    expect(testerPremium(s)).toBe(true);
    setTesterPremium(false, s);
    expect(has('premium')).toBe(false);
    expect(testerPremium(s)).toBe(false);
  });
});

const STAGING = 'https://ogbcrkazhvsjiiuxuiay.supabase.co';
const PRODUCTION = 'https://tjvbycnhkilhvvgmnfki.supabase.co';

describe('a build of the store app', () => {
  const start = async (backend: string | undefined, storage = fake()) => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', backend);
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { __PROST_NATIVE__: { platform: 'ios' }, addEventListener() {} });
    vi.stubGlobal('document', { documentElement: { classList: { add() {} } }, addEventListener() {} });
    const tester = await import('./tester');
    const store = await import('./store');
    const { unlocked, FEATURES } = await import('./catalog');
    tester.restoreTesterPremium();
    // What the store app says on every start: nothing bought.
    store.applyNative({ active: [] });
    const open = (Object.keys(FEATURES) as (keyof typeof FEATURES)[]).filter((id) => unlocked(id)).length;
    return { tester, store, storage, open, all: Object.keys(FEATURES).length };
  };
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('on staging has every Premium feature open from the first start', async () => {
    const { tester, open, all } = await start(STAGING);
    expect(tester.testerAvailable).toBe(true);
    expect(open).toBe(all);
  });

  it('on staging keeps the switch off once it was switched off, to try the locks and the Store', async () => {
    const { tester, store, storage } = await start(STAGING);
    tester.setTesterPremium(false, storage);
    expect(store.has('premium')).toBe(false);
    expect((await start(STAGING, storage)).open).toBe(0);
  });

  it.each([PRODUCTION, undefined, `${STAGING}.example.com`])('on %s has nothing open and no switch, whatever the phone remembers', async (backend) => {
    const storage = fake();
    storage.setItem('tester-premium', '1');
    const { tester, store, open } = await start(backend, storage);
    expect(tester.testerAvailable).toBe(false);
    expect(open).toBe(0);
    tester.setTesterPremium(true, storage);
    expect(store.has('premium')).toBe(false);
  });
});
