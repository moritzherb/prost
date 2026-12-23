import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * What main.tsx starts beside the app itself: the website's service worker (offline copy, updates)
 * is for the website only. The store app has the page inside it.
 */
const m = vi.hoisted(() => ({ cloudOn: true, calls: [] as string[] }));
const nothing = () => ({});
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render: () => {} }) }));
vi.mock('./App', () => ({ default: nothing }));
vi.mock('./components/ErrorBoundary', () => ({ default: nothing }));
vi.mock('./net/RoomProvider', () => ({ RoomProvider: nothing }));
vi.mock('./state/AppState', () => ({ AppProvider: nothing }));
vi.mock('./lib/appHeight', () => ({ watchAppHeight: nothing }));
vi.mock('./lib/fold', () => ({ watchFolds: nothing }));
vi.mock('./lib/keyboard', () => ({ watchKeyboard: nothing }));
vi.mock('./lib/boxes', () => ({ watchBoxes: nothing }));
vi.mock('./lib/forgetTyping', () => ({ watchTyping: nothing }));
vi.mock('./lib/launch', () => ({ BOOT_GROUND: '', SPLASH_MS: 0, fadeBoot: nothing }));
vi.mock('./lib/themeColor', () => ({ coverTop: nothing }));
vi.mock('./lib/fx', () => ({ wakeAudio: nothing }));
vi.mock('./lib/ripple', () => ({ watchRipples: nothing }));
vi.mock('./lib/radioKeys', () => ({ installRadioKeys: nothing }));
vi.mock('./lib/storage', () => ({ forgetSetups: nothing }));
vi.mock('./lib/update', () => ({ watchForUpdates: () => void m.calls.push('updates') }));
vi.mock('./premium/cosmetics', () => ({ watchCosmetics: nothing }));
vi.mock('./premium/store', () => ({ applyNative: nothing }));
vi.mock('./premium/tester', () => ({ restoreTesterPremium: nothing }));
vi.mock('./premium/serverSync', () => ({ linker: () => (m.calls.push('purchases'), nothing) }));
vi.mock('./net/cloud', () => ({ get cloudOn() { return m.cloudOn; }, cloudUserId: nothing, syncEntitlements: nothing }));
vi.mock('./net/backupSync', () => ({ watchBackupSync: nothing }));
vi.mock('./net/accountSync', () => ({ applyPending: nothing }));
vi.mock('./net/social', () => ({ watchPresence: nothing }));
vi.mock('./progress/season', () => ({ loadRewards: nothing }));
vi.mock('./economy/shop', () => ({ loadShopItems: nothing }));

async function start({ app, cloud }: { app: boolean; cloud: boolean }) {
  m.cloudOn = cloud;
  m.calls = [];
  vi.resetModules();
  vi.stubEnv('PROD', true);
  const loaded: (() => void)[] = [];
  const page = {
    __PROST_NATIVE__: app ? { platform: 'android', version: '1.0.0', storeSafe: true } : undefined,
    location: { hash: '' },
    addEventListener: (type: string, f: () => void) => type === 'load' && loaded.push(f),
  };
  vi.stubGlobal('window', page);
  vi.stubGlobal('document', { addEventListener: nothing, getElementById: () => null, documentElement: { classList: { add: nothing } } });
  vi.stubGlobal('navigator', { serviceWorker: { register: async (file: string) => void m.calls.push(file) } });
  vi.stubGlobal('requestAnimationFrame', nothing);
  await import('./main');
  loaded.forEach((f) => f());
  return m.calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the service worker', () => {
  it('serves the website, and checks for a newer one', async () => {
    for (const cloud of [true, false]) expect(await start({ app: false, cloud })).toEqual(['updates', './sw.js']);
  });

  it('is never installed by the store app, with the backend or without: it would bring the website into the app', async () => {
    expect(await start({ app: true, cloud: true })).toEqual(['purchases']);
    expect(await start({ app: true, cloud: false })).toEqual([]);
  });
});
