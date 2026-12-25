import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * What an account owns (looks bought with Dice Coins, season rewards) on a phone that never bought
 * anything itself: a second phone, or this one after signing in.
 */
const m = vi.hoisted(() => ({ store: {} as Record<string, string>, user: null as null | { is_anonymous: boolean }, asked: [] as string[], offline: false, owned: [] as unknown[] }));
vi.mock('../lib/storage', () => ({
  load: (key: string, fallback: unknown) => (key in m.store ? JSON.parse(m.store[key]) : fallback),
  save: (key: string, value: unknown) => void (m.store[key] = JSON.stringify(value)),
}));
vi.mock('../net/cloud', () => {
  const sb = { rpc: async (name: string) => (m.asked.push(name), m.offline ? { data: null, error: { message: 'fetch' } } : { data: name === 'shop_mine' ? ['modes.palace'] : [], error: null }) };
  return { cloudOn: true, CloudError: Error, cloudFail: () => {
    throw new Error('offline');
  }, signedIn: async () => sb, keptUser: () => m.user };
});
vi.mock('../premium/store', () => ({ setShopItems: (l: unknown) => void m.owned.push(l), setRewards: () => {} }));
vi.mock('../progress/sessions', () => ({ flushFinishes: async () => {}, forgetSessions: () => {} }));

const { loadShopItems } = await import('./shop');
const { loadRewards } = await import('../progress/season');

/** The app starts: what does it ask the server for? */
async function start() {
  m.asked = [];
  loadShopItems();
  loadRewards();
  await new Promise((done) => setTimeout(done));
  return m.asked.sort();
}

beforeEach(() => {
  m.store = {};
  m.user = null;
  m.offline = false;
  m.owned = [];
});

describe('what is owned, on every start', () => {
  it('comes with the account onto a phone that bought nothing itself', async () => {
    m.user = { is_anonymous: false };
    expect(await start()).toEqual(['season_rewards', 'shop_mine']);
  });

  it('is asked for by a guest only once something was bought or claimed', async () => {
    expect(await start()).toEqual([]);
    m.user = { is_anonymous: true };
    expect(await start()).toEqual([]);
    m.store['shop-bought'] = 'true';
    expect(await start()).toEqual(['shop_mine']);
  });

  it('comes as soon as there is a connection when the app was started without one', async () => {
    const heard: Record<string, () => void> = {};
    vi.stubGlobal('window', { addEventListener: (type: string, fn: () => void) => void (heard[type] = fn) });
    Object.assign(m, { user: { is_anonymous: false }, offline: true });
    await start();
    expect(m.owned).toEqual([]);
    m.offline = false;
    heard.online();
    await new Promise((done) => setTimeout(done));
    expect(m.owned).toEqual([['modes.palace']]);
    vi.unstubAllGlobals();
  });
});
