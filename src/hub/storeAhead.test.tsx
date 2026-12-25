import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { phone, show } from '../testDom';

/* The Store and what it leads to, and Friends: there in the first frame, with what the server said last. */
vi.stubGlobal('HashChangeEvent', class { constructor(public type: string) {} });
const to = (state: string | null, _: string, hash: string) => void ((location.hash = hash), Object.assign(history, { state }));
vi.stubGlobal('history', { state: null, pushState: to, replaceState: to, back() {} });
const server = vi.hoisted(() => ({ ms: 0, balance: 1000, calls: [] as string[], user: { id: 'u1' } as object | null }));
const season = { id: 's1', name: 'Season One', starts_at: '2026-12-01T00:00:00Z', ends_at: '2027-02-01T00:00:00Z', levels: [{ xp: 100 }, { xp: 250 }], xp: 130 };
const rpc = vi.hoisted(() => async (fn: string) => {
  server.calls.push(fn);
  if (server.ms) await new Promise((r) => setTimeout(r, server.ms));
  if (fn === 'shop_catalog') return { data: { items: [{ id: 'card-back.gold', category: 'card_back', price: 300 }], prices: {} }, error: null };
  if (fn === 'coins_mine') return { data: { balance: server.balance, history: [{ id: 1, kind: 'day', amount: 5, at: '2026-12-20T00:00:00Z', game: null }], rules: {} }, error: null };
  if (fn === 'season_current') return { data: season, error: null };
  if (fn === 'social_me') return { data: [{ handle: 'ABCDEFGH', name: 'Ann', color: '#ffffff' }], error: null };
  if (fn === 'social_friends') return { data: [{ handle: 'BBBBBBBB', name: 'Ben', color: '#ffffff', state: 'friend' }], error: null };
  return { data: null, error: null };
});
vi.mock('../net/cloud', async (original) => ({ ...(await original<object>()), cloudOn: true, keptUser: () => server.user, alreadySignedIn: async () => null, signedIn: async () => ({ rpc }) }));

const { default: Hub } = await import('./Hub');
// (Read already, as in the store app: the Hub's own load of them takes no time.)
await Promise.all([import('./Shop'), import('./Coins'), import('./SeasonPass')]);
const { forgetAnswers } = await import('../net/last');
const { navigate, paths } = await import('../lib/router');

beforeEach(() => {
  phone.clear();
  forgetAnswers();
  Object.assign(server, { ms: 0, balance: 1000, calls: [], user: { id: 'u1' } });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => vi.useRealTimers());
/** The Hub's start page, looked at until its Store is ready. */
const lookAtHub = async () => {
  const ui = await show(<Hub />);
  await vi.waitFor(async () => (await ui.wait(20), expect(server.calls.length).toBeGreaterThan(2)));
  await ui.close();
};

it('opened from the Hub the Store, the wallet’s history and the pass are whole in their first frame, before the server answers again', async () => {
  await lookAtHub();
  server.ms = 5000;
  for (const [area, words] of [
    ['store', ['Store', '1,000', 'Level 1', '300']],
    ['coins', ['1,000', 'First game of the day']],
    ['pass', ['Season One', '130']],
  ] as const) {
    const ui = await show(<Hub area={area} />);
    for (const word of words) expect(ui.text()).toContain(word);
    await ui.close();
  }
});

it('shows what the server says now as soon as it does', async () => {
  await lookAtHub();
  server.balance = 640;
  const ui = await show(<Hub area="store" />);
  await ui.wait(50);
  expect(ui.box.querySelector('.shop-dice')!.textContent).toContain('640');
  await ui.close();
});

it('asks for the level beside the prices, not after them', async () => {
  server.ms = 5000;
  const ui = await show(<Hub area="store" />);
  await vi.waitFor(async () => (await ui.wait(20), expect(server.calls).toContain('season_current')));
  await ui.close();
});

it('never makes a user only because someone looks at the Hub, and never shows one user’s Dice to another', async () => {
  server.user = null;
  const ui = await show(<Hub />);
  await ui.wait(100);
  expect(server.calls).toEqual([]);
  await ui.close();
  server.user = { id: 'u1' };
  await lookAtHub();
  Object.assign(server, { ms: 5000, user: { id: 'u2' } });
  const store = await show(<Hub area="store" />);
  expect(store.text()).toContain('Store');
  expect(store.box.querySelector('.shop-dice')!.textContent).not.toContain('1,000');
  await store.close();
});

it('the arrow on the profile leads back to the Store it was opened from, else to the Hub', async () => {
  for (const [from, back] of [[paths.hub('store'), paths.hub('store')], [undefined, paths.hub()]] as const) {
    navigate(paths.hub('profile'), from);
    const ui = await show(<Hub area="profile" />);
    ui.tap('Back');
    expect(location.hash).toBe(`#${back}`);
    await ui.close();
  }
});

it('Friends: whole in the first frame when an account comes from the Hub, and asked for all at once when not', async () => {
  server.user = { id: 'u1', is_anonymous: false };
  await lookAtHub();
  server.ms = 5000;
  const after = await show(<Hub area="friends" />);
  for (const word of ['ABCD-EFGH', 'Ben']) expect(after.text()).toContain(word);
  await after.close();
  forgetAnswers();
  Object.assign(server, { ms: 300, calls: [] });
  const direct = await show(<Hub area="friends" />);
  await direct.wait(250);
  expect(server.calls).toEqual(expect.arrayContaining(['social_me', 'social_friends']));
  await direct.wait(100);
  expect(direct.text()).toContain('Ben');
  await direct.close();
});
