import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoinOffer } from '../economy/ads';
import { phone, show } from '../testDom';

/** The server and the store app, as the wallet asks them. */
const world = vi.hoisted(() => ({
  native: true,
  balance: 100,
  offer: null as CoinOffer | null,
  sold: [] as { product: string; coins: number; price: string }[],
  answer: 'ok' as string,
  paid: 0,
}));
vi.mock('../economy/coins', async (original) => ({ ...(await original<object>()), fetchCoins: async () => ({ balance: world.balance, history: [], rules: {} }) }));
vi.mock('../economy/packs', async (original) => ({
  ...(await original<object>()),
  fetchPacks: async () => world.sold,
  buyPack: async () => {
    if (world.answer === 'ok') setTimeout(() => (world.balance += world.paid), 3000);
    return world.answer;
  },
}));
vi.mock('../economy/ads', async (original) => ({
  ...(await original<object>()),
  adsHere: () => world.native,
  fetchCoinOffer: async () => world.offer,
  openCoinTicket: async () => ({ ticket: 't' }),
  playAd: async () => 'earned',
  coinConfirmation: async () => {
    world.balance += 5;
    world.offer = { ...world.offer!, left: world.offer!.left - 1 };
    return { ticket: 't', coins: 5, balance: world.balance, refused: null };
  },
}));
vi.mock('../lib/native', async (original) => ({
  ...(await original<object>()),
  get isNative() {
    return world.native;
  },
}));
vi.mock('../net/cloud', async (original) => ({ ...(await original<object>()), cloudOn: true }));

const { default: Wallet, Packs } = await import('./Wallet');
const read = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
const offer: CoinOffer = { enabled: true, verified: true, coins: 5, limit: 3, left: 3, resetsAt: '2026-12-24T00:00:00Z' };
const packs = [
  { product: 'dice_coins_500', coins: 500, price: '0,99 €' },
  { product: 'dice_coins_10000', coins: 10000, price: '12,99 €' },
];

beforeEach(() => {
  phone.clear();
  Object.assign(world, { native: true, balance: 100, offer, sold: packs, answer: 'ok', paid: 500 });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
});
afterEach(() => vi.useRealTimers());

const open = async (onBalance = vi.fn(), balance: number | null = 100) => {
  const s = await show(<Wallet open onClose={() => {}} balance={balance} onBalance={onBalance} />);
  await s.wait(50);
  return { ...s, onBalance, says: () => s.text().replace(/\s+/g, ' ') };
};

describe('the wallet', () => {
  it('shows the Dice, the ad with what is left today, and the packages', async () => {
    const s = await open();
    expect(s.says()).toContain('100 Dice');
    expect(s.says()).toContain('Watch an ad for 5 Dice');
    expect(s.says()).toContain('3 of 3 ads left today.');
    expect(s.says()).toContain('10,000 Dice12,99 €');
    await s.close();
  });

  it('a watched ad adds what the server paid, and one less is left', async () => {
    const s = await open();
    s.tap(/^Watch an ad/);
    await s.wait(50);
    expect(s.onBalance).toHaveBeenLastCalledWith(105);
    expect(s.says()).toContain('+5 Dice added.');
    expect(s.says()).toContain('2 of 3 ads left today.');
    await s.close();
  });

  it('after the third ad there is nothing to tap until the next day', async () => {
    world.offer = { ...offer, left: 0 };
    const s = await open();
    expect(s.has(/Watch an ad/)).toBe(false);
    expect(s.says()).toContain('No ads left today.');
    await s.close();
  });

  it('while ads are switched off on the server it says so, with nothing to tap', async () => {
    world.offer = { ...offer, enabled: false };
    const s = await open();
    expect(s.has(/Watch an ad/)).toBe(false);
    expect(s.says()).toContain('Watch an ad for 5 Dice');
    expect(s.says()).toContain('Not available yet.');
    await s.close();
  });

  it('in the browser there are no ads and no packages, and it says where they are', async () => {
    Object.assign(world, { native: false, sold: [] });
    const s = await open();
    expect(s.says()).not.toContain('Watch an ad');
    expect(s.says()).toContain('Purchases are made in the prost app from the App Store or Google Play.');
    await s.close();
  });

  it('a bought package is added once the server has it, not when the store says yes', async () => {
    const s = await open();
    s.tap(/^500/);
    await s.wait(2100);
    expect(s.says()).not.toContain('added.');
    await s.wait(4000);
    expect(s.onBalance).toHaveBeenLastCalledWith(600);
    expect(s.says()).toContain('+500 Dice added.');
    await s.close();
  });

  it('does not call bought Dice added while it only learns the old balance', async () => {
    const s = await open(vi.fn(), null);
    s.tap(/^500/);
    await s.wait(2100);
    expect(s.says()).not.toContain('added.');
    await s.wait(4000);
    expect(s.says()).toContain('+500 Dice added.');
    await s.close();
  });

  it('a cancelled purchase says that nothing was charged', async () => {
    world.answer = 'cancelled';
    const s = await open();
    s.tap(/^500/);
    await s.wait(50);
    expect(s.text()).toContain('Purchase cancelled. Nothing was charged.');
    await s.close();
  });
});

describe('coin packages in the wallet', () => {
  const packs = [
    { product: 'dice_coins_500', coins: 500, price: '0,99 €' },
    { product: 'dice_coins_10000', coins: 10000, price: '12,99 €' },
  ];
  it('shows nothing without packages (outside the store app, or none sold yet)', () => {
    expect(renderToStaticMarkup(<Packs packs={[]} busy={null} onBuy={() => {}} />)).toBe('');
  });
  it('shows the server amount with the store price, and no buttons while one purchase runs', () => {
    const idle = renderToStaticMarkup(<Packs packs={packs} busy={null} onBuy={() => {}} />);
    expect(read(idle)).toContain('10,000 Dice');
    expect(idle).toContain('12,99 €');
    expect([...idle.matchAll(/<button/g)]).toHaveLength(2);
    const busy = renderToStaticMarkup(<Packs packs={packs} busy="dice_coins_500" onBuy={() => {}} />);
    expect(busy).toContain('Waiting for the store');
    expect(busy).not.toContain('<button');
  });

  it('says refunds go through Apple or Google under their policies, without promising one (E14)', () => {
    const h = renderToStaticMarkup(<Packs packs={packs} busy={null} onBuy={() => {}} />);
    expect(h).toContain('You can ask Apple or Google for a refund under their refund policies; if they grant it, what is still unspent from that purchase is taken back.');
  });
});
