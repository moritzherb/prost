import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { phone, show } from '../testDom';
import type { Entitlement } from '../premium/entitlements';

vi.stubGlobal('HashChangeEvent', class { constructor(public type: string) {} });
vi.stubGlobal('history', { ...history, pushState: (_s: unknown, _t: string, hash: string) => void (location.hash = hash) });

// No real look is for sale yet (docs/PHASE5_ECONOMY.md E8), so the tests add one made for the shop.
vi.mock('../premium/cosmetics', async (original) => {
  const m = await original<typeof import('../premium/cosmetics')>();
  m.COSMETICS.push({ id: 'test-gold', category: 'card-back', name: 'Test gold', requires: 'shop_item:test-gold' });
  return m;
});

/** The server as the phone sees it. */
const server = vi.hoisted(() => ({
  down: false,
  listDown: false,
  balance: 1000,
  items: [] as { id: string; category: string; price: number }[],
  mine: [] as string[],
  season: null as object | null,
  calls: [] as [string, unknown][],
}));
const rpc = vi.hoisted(() => async (fn: string, args?: { p_item?: string }) => {
  server.calls.push([fn, args]);
  if (server.down) return { data: null, error: { message: 'boom' } };
  if (fn === 'shop_catalog') return { data: { items: server.items, prices: {} }, error: null };
  if (fn === 'coins_mine') return { data: { balance: server.balance, history: [], rules: {} }, error: null };
  if (fn === 'season_current') return { data: server.season, error: null };
  if (fn === 'shop_mine' && server.listDown) return { data: null, error: { message: 'boom' } };
  if (fn === 'shop_mine') return { data: server.mine, error: null };
  if (fn === 'shop_buy') {
    const it = server.items.find((i) => i.id === args?.p_item);
    if (!it) return { data: null, error: { code: 'P0002' } };
    if (it.price > server.balance) return { data: null, error: { code: 'P0004' } };
    server.balance -= it.price;
    server.mine.push(it.id);
    return { data: { new: true, balance: server.balance }, error: null };
  }
  return { data: null, error: null };
});
vi.mock('../net/cloud', async (original) => ({ ...(await original<object>()), cloudOn: true, alreadySignedIn: async () => null, signedIn: async () => ({ rpc }) }));

const { goods, premiumPrice, SECTIONS, default: ShopPage } = await import('./Shop');
const { default: Hub } = await import('./Hub');
const { galleryLooks } = await import('../premium/Collection');
const { COSMETICS, selectedCosmetic } = await import('../premium/cosmetics');
const { unlocked } = await import('../premium/catalog');
const { closePaywall, getPaywall } = await import('../premium/paywallStore');
const { setDevEntitlements, setShopItems } = await import('../premium/store');
const { forgetAnswers } = await import('../net/last');
const set = (...e: Entitlement[]) => new Set<Entitlement>(e);

beforeEach(() => {
  phone.clear();
  forgetAnswers();
  Object.assign(server, { down: false, listDown: false, balance: 1000, items: [], mine: [], season: null, calls: [] });
  setShopItems([]);
  setDevEntitlements([]);
  closePaywall();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => vi.useRealTimers());

const open = async (ui = <ShopPage />) => {
  const s = await show(ui);
  await s.wait(100);
  return s;
};
const read = (s: { text: () => string }) => s.text().replace(/\s+/g, ' ');

describe('what the Store sells', () => {
  it('names the price of every Premium plan, by the month and by the year, and never breaks one in two', () => {
    const month = { id: 'm', title: 'prost Premium', price: '5,99 €', period: 'P1M' };
    const year = { id: 'y', title: 'prost Premium', price: '39,99 €', period: 'P1Y' };
    const noAds = { id: 'n', title: 'No Ads', price: '4,99 €' };
    expect(premiumPrice([month, year, noAds])).toBe('5,99_€_per_month or 39,99_€_per_year'.replace(/_/g, '\u00a0'));
    expect(premiumPrice([month, noAds])).toBe('5,99_€_per_month'.replace(/_/g, '\u00a0'));
    expect(premiumPrice([noAds])).toBe('See what’s on offer');
    expect(premiumPrice(null)).toBe('See what’s on offer');
  });

  it('has a section for every kind of look, each in one only', () => {
    const kinds = SECTIONS.flatMap((s) => s.looks);
    expect([...kinds].sort()).toEqual([...new Set(COSMETICS.map((c) => c.category))].sort());
  });

  it('takes the price for Dice from the server, for a look of the shop’s own and for a Premium one; the rest stays Premium', () => {
    const catalog = { items: [{ id: 'test-gold', category: 'card_back', price: 300 }, { id: 'card-back.neon', category: 'card_back', price: 310 }, { id: 'from-a-newer-app', category: 'frame', price: 250 }], prices: {} };
    expect(goods(['card-back'], catalog, set()).map((g) => [g.look.id, g.price])).toEqual([
      ['neon', 310],
      ['velvet', undefined],
      ['gold', undefined],
      ['test-gold', 300],
    ]);
  });

  it('leaves out free looks, and a look of the shop’s own that is neither for sale nor owned', () => {
    const ids = (owned: Set<Entitlement>) => goods(['card-back'], null, owned).map((g) => g.look.id);
    expect(ids(set())).toEqual(['neon', 'velvet', 'gold']);
    expect(ids(set('shop_item:test-gold'))).toContain('test-gold');
  });

  it('keeps a shop look out of the gallery until it is bought, Premium or not', () => {
    const ids = (owned: Set<Entitlement>) => galleryLooks('card-back', owned).map((c) => c.id);
    expect(ids(set())).not.toContain('test-gold');
    expect(ids(set('premium'))).not.toContain('test-gold');
    expect(ids(set('premium'))).toContain('neon');
    expect(ids(set('shop_item:test-gold'))).toContain('test-gold');
  });
});

describe('the Store', () => {
  it('opens as the Hub’s Store, and for the addresses it had before (Discover in an older app’s widget)', async () => {
    for (const area of ['store', 'shop', 'discover']) {
      const s = await open(<Hub area={area} />);
      await vi.waitFor(async () => (await s.wait(20), expect(s.text()).toContain('No Ads')));
      await s.close();
    }
  });

  it('shows the Dice, and the level with the XP on the way to the next one', async () => {
    server.season = { id: 's1', name: 'One', starts_at: '2026-12-01T00:00:00Z', ends_at: '2027-02-01T00:00:00Z', levels: [{ xp: 100 }, { xp: 250 }, { xp: 500 }], xp: 130 };
    const s = await open();
    expect(s.has(/^Level 1, 30 of 150 XP/)).toBe(false); // the spoken name, below
    expect(s.box.querySelector('.shop-level')!.getAttribute('aria-label')).toBe('Level 1, 30 of 150 XP. Season Pass');
    expect(read(s)).toContain('30/150');
    expect(s.box.querySelector('.shop-dice')!.textContent).toContain('1,000');
    await s.close();
  });

  it('invents no level while no season runs', async () => {
    const s = await open();
    expect(s.box.querySelector('.shop-level')!.textContent).toBe('No season');
    await s.close();
  });

  it('asks before it charges, with the price on the button only, and has the look ready to use', async () => {
    server.items = [{ id: 'card-back.gold', category: 'card_back', price: 300 }];
    const s = await open();
    s.tap(/^GoldCard backs300/);
    await s.wait(50);
    const sheet = document.querySelector('.shop-confirm')!.textContent!.replace(/\s+/g, ' ').trim();
    expect(sheet).toBe('Buy for 300 Dice');
    expect(server.calls.some(([fn]) => fn === 'shop_buy')).toBe(false);
    s.tap(/^Buy for 300/);
    await s.wait(50);
    expect(server.calls.filter(([fn]) => fn === 'shop_buy')).toEqual([['shop_buy', { p_item: 'card-back.gold' }]]);
    expect(s.box.querySelector('.shop-dice')!.textContent).toContain('700');
    expect(read(s)).toContain('Gold is yours');
    s.tap('Use it now');
    await s.wait(500);
    expect(selectedCosmetic('card-back')).toBe('gold');
    expect(s.has(/^GoldCard backsIn use/)).toBe(false);
    expect(read(s)).toContain('GoldCard backsIn use');
    await s.close();
  });

  it('says a look is yours once it’s paid, even when the list of what you own doesn’t load after it', async () => {
    server.items = [{ id: 'card-back.gold', category: 'card_back', price: 300 }];
    const s = await open();
    server.listDown = true;
    s.tap(/^GoldCard backs300/);
    await s.wait(100);
    s.tap(/^Buy for/);
    await s.wait(100);
    expect(read(s)).toContain('Gold is yours');
    expect(read(s)).not.toContain('Nothing was charged');
    expect(s.box.querySelector('.shop-dice')!.textContent).toContain('700');
    await s.close();
  });

  const refusal = () => document.querySelector('.shop-short')?.textContent?.replace(/\s+/g, ' ').trim();

  it('with too few Dice the look itself says so for a moment, and nothing is asked of the server', async () => {
    server.items = [{ id: 'card-back.gold', category: 'card_back', price: 300 }];
    server.balance = 40;
    const s = await open();
    s.tap(/^GoldCard backs300/);
    await s.wait(50);
    expect(document.querySelector('.shop-confirm')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Buy for 300 Dice');
    s.tap(/^Buy for 300/);
    await s.wait(100);
    expect(refusal()).toBe('Not enough Dice');
    await s.wait(2000);
    expect(refusal()).toBeUndefined();
    expect(document.querySelector('.shop-confirm')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Buy for 300 Dice');
    expect(server.calls.some(([fn]) => fn === 'shop_buy')).toBe(false);
    await s.close();
  });

  it('says the same when only the server knows: the Dice were spent on another phone', async () => {
    server.items = [{ id: 'card-back.gold', category: 'card_back', price: 300 }];
    const s = await open();
    s.tap(/^GoldCard backs300/);
    await s.wait(50);
    server.balance = 40;
    s.tap(/^Buy for 300/);
    await s.wait(100);
    expect(refusal()).toBe('Not enough Dice');
    expect(s.box.querySelector('.shop-dice')!.textContent).toContain('40');
    expect(server.balance).toBe(40);
    await s.close();
  });

  it('names the kind of a look only where the shelf’s title doesn’t', async () => {
    const s = await open();
    const card = (name: string) => [...s.box.querySelectorAll('.shop-card')].find((c) => c.querySelector('.shop-card-name')!.textContent === name)!;
    expect(!!card('Ruby').querySelector('.shop-card-kind')).toBe(false);
    expect(card('Ebony').querySelector('.shop-card-kind')!.textContent).toBe('Box');
    await s.close();
  });

  it('shows Premium as the crown alone; only a screen reader gets the word', async () => {
    const s = await open();
    const crowns = [...s.box.querySelectorAll('.shop-crown')];
    expect(crowns.length).toBeGreaterThan(20);
    expect(crowns.every((c) => c.querySelector('.sr-only')?.textContent === 'Premium' && c.textContent === 'Premium')).toBe(true);
    await s.close();
  });

  it('a look gone from the shop is not charged, and says so', async () => {
    server.items = [{ id: 'card-back.gold', category: 'card_back', price: 300 }];
    const s = await open();
    s.tap(/^GoldCard backs300/);
    server.items = [];
    s.tap(/^Buy for 300/);
    await s.wait(50);
    expect(s.text()).toContain('This isn’t for sale any more.');
    expect(server.balance).toBe(1000);
    await s.close();
  });

  it('sells a game’s modes for Dice, says what is in them, and has them open without Premium', async () => {
    server.items = [{ id: 'modes.schweinerei', category: 'pack_standard', price: 2000 }];
    server.balance = 2500;
    const s = await open();
    const sheet = () => document.querySelector('.shop-confirm')!.textContent!.replace(/\s+/g, ' ').trim();
    expect(unlocked('schweinerei.risk')).toBe(false);
    s.tap(/^PigsRisk mode, Custom challenges2,000/);
    await s.wait(50);
    expect(sheet()).toBe('Risk modeCustom challengesBuy for 2,000 Dice');
    s.tap(/^Buy for 2,000/);
    await s.wait(50);
    expect(server.calls.filter(([fn]) => fn === 'shop_buy')).toEqual([['shop_buy', { p_item: 'modes.schweinerei' }]]);
    expect([unlocked('schweinerei.risk'), unlocked('schweinerei.challenges'), unlocked('kings-cup.rules')]).toEqual([true, true, false]);
    expect(sheet()).toContain('These modes are yours.');
    s.tap('Play');
    await s.wait(500);
    expect(location.hash).toBe('#/games/schweinerei');
    await s.close();
  });

  it('marks a price with the crown where Premium has the look too, and not where only Dice buy it', async () => {
    server.items = [{ id: 'card-back.gold', category: 'card_back', price: 300 }, { id: 'card-back.night', category: 'card_back', price: 300 }];
    const s = await open();
    const foot = (name: string) => [...s.box.querySelectorAll('.shop-card')].find((c) => c.querySelector('.shop-card-name')!.textContent === name)!.querySelector('.shop-card-foot')!;
    expect(!!foot('Gold').querySelector('.shop-crown')).toBe(true);
    expect(!!foot('Night sky').querySelector('.shop-crown')).toBe(false);
    expect(foot('Night sky').textContent).toContain('300');
    await s.close();
  });

  it('a Premium look, a game’s modes, Premium and No Ads each open their own buy window', async () => {
    const s = await open();
    for (const [button, feature] of [
      [/^VelvetCard backsPremium/, 'cosmetics.card-backs'],
      [/Number FlipSurvival/, 'number-flip.survival'],
      [/^prost Premium/, undefined],
      [/^No Ads/, 'no_ads'],
    ] as const) {
      s.tap(button);
      expect(getPaywall()).toEqual(feature ? { open: true, feature } : { open: true });
      closePaywall();
    }
    await s.close();
  });

  it('with Premium the looks are there to use, not to buy', async () => {
    server.items = [{ id: 'card-back.gold', category: 'card_back', price: 300 }];
    setDevEntitlements(['premium']);
    const s = await open();
    s.tap(/^GoldCard backsUse/);
    expect(selectedCosmetic('card-back')).toBe('gold');
    expect(getPaywall().open).toBe(false);
    await s.close();
  });

  it('still shows what there is when the server can’t be reached, without a price or a balance, and tries again', async () => {
    server.down = true;
    server.items = [{ id: 'card-back.gold', category: 'card_back', price: 300 }];
    const s = await open();
    expect(s.has(/^GoldCard backsPremium/)).toBe(true);
    expect(s.box.querySelector('.shop-dice')!.textContent).not.toMatch(/\d/);
    server.down = false;
    s.tap('Try again');
    await s.wait(50);
    expect(s.has(/^GoldCard backs300/)).toBe(true);
    await s.close();
  });
});
