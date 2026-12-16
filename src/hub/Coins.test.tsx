import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cleanCoins } from '../economy/coins';
import type { AdOffer } from '../economy/ads';
import { AdOffers, Balance, coinLabel, Earn, Packs } from './Coins';

const coins = cleanCoins({
  balance: 1250,
  history: [],
  rules: { short: 5, medium: 10, long: 15, session: null, first_of_day: 5, daily_cap: null },
})!;

describe('Dice Coins page', () => {
  it('shows the balance the server sent', () => {
    expect(renderToStaticMarkup(<Balance coins={coins} />)).toMatch(/<span class="stat-num">1,250<\/span> Dice Coins/);
  });

  it('lists what a game pays and leaves out amounts still open', () => {
    const html = renderToStaticMarkup(<Earn coins={coins} />);
    expect([...html.matchAll(/class="coins-amount up">([^<]+)</g)].map((m) => m[1])).toEqual(['+5', '+10', '+15', '+5']);
    expect(html).not.toContain('Open-ended game');
    expect(html).toContain('Premium adds no coins.');
  });

  it('shows nothing to earn when no amount is set', () => {
    expect(renderToStaticMarkup(<Earn coins={{ ...coins, rules: { short: null, medium: null, long: null, session: null, firstOfDay: null } }} />)).toBe('');
  });

  it('names each change', () => {
    const at = 0;
    const nameOf = (id: string) => ({ trash: 'Trash' })[id];
    expect(coinLabel({ id: 1, kind: 'game', amount: 10, at, game: 'trash' }, nameOf)).toBe('Trash');
    expect(coinLabel({ id: 2, kind: 'game', amount: 10, at, game: 'gone' }, nameOf)).toBe('A finished game');
    expect(coinLabel({ id: 3, kind: 'day', amount: 5, at, game: null }, nameOf)).toBe('First game of the day');
    expect(coinLabel({ id: 4, kind: 'shop', amount: -250, at, game: null }, nameOf)).toBe('Coins spent');
    expect(coinLabel({ id: 5, kind: 'ad', amount: 20, at, game: null }, nameOf)).toBe('Rewarded ad');
    expect(coinLabel({ id: 6, kind: 'wheel', amount: 20, at, game: null }, nameOf)).toBe('Wheel of Luck bonus');
    expect(coinLabel({ id: 7, kind: 'refund', amount: 250, at, game: null }, nameOf)).toBe('Refund');
    expect(coinLabel({ id: 8, kind: 'iap', amount: 500, at, game: null }, nameOf)).toBe('Dice Coins bought');
  });
});

describe('rewarded ads on the Dice Coins page', () => {
  const odds = [{ multiplier: 1, weight: 40 }, { multiplier: 2, weight: 30 }, { multiplier: 3, weight: 20 }, { multiplier: 5, weight: 10 }];
  const offer: AdOffer = { coins: 20, wheel: true, left: 3, nextAt: null, multiplier: null, odds };
  const html = (o: Partial<AdOffer>, now = 0) =>
    renderToStaticMarkup(<AdOffers offer={{ ...offer, ...o }} busy={null} now={now} onWatch={() => {}} />);

  it('shows nothing while ads are off (E1 to E4 undecided)', () => {
    expect(html({ coins: null, wheel: false, left: null })).toBe('');
  });

  it('says the reward and the wheel odds before the ad', () => {
    const h = html({});
    expect(h).toContain('Watch an ad for 20 Dice Coins');
    expect(h).toContain('x1 40 %, x2 30 %, x3 20 %, x5 10 %');
    expect(h).toContain('Paid only when the ad has played to the end.');
  });

  it('turns the buttons off at the daily limit and in the cooldown', () => {
    expect(html({ left: 0 })).toContain('No more ads today.');
    expect([...html({ left: 0 }).matchAll(/<button[^>]*disabled/g)]).toHaveLength(2);
    expect(html({ nextAt: 60_000 }, 0)).toMatch(/Next ad from/);
  });

  it('shows a waiting multiplier and offers no second wheel (they don’t stack)', () => {
    const h = html({ multiplier: { value: 3, expiresAt: 86_400_000 } });
    expect(h).toContain('x3 on your next game');
    expect(h).not.toContain('spin the Wheel of Luck');
  });
});

describe('coin packages on the Dice Coins page', () => {
  const packs = [
    { product: 'prost_coins_500', coins: 500, price: '0,99 €' },
    { product: 'prost_coins_10000', coins: 10000, price: '12,99 €' },
  ];
  it('shows nothing without packages (outside the store app, or none sold yet)', () => {
    expect(renderToStaticMarkup(<Packs packs={[]} busy={null} onBuy={() => {}} />)).toBe('');
  });
  it('shows the server amount with the store price, and no buttons while one purchase runs', () => {
    const idle = renderToStaticMarkup(<Packs packs={packs} busy={null} onBuy={() => {}} />);
    expect(idle).toContain('10,000 Dice Coins');
    expect(idle).toContain('12,99 €');
    expect([...idle.matchAll(/<button/g)]).toHaveLength(2);
    const busy = renderToStaticMarkup(<Packs packs={packs} busy="prost_coins_500" onBuy={() => {}} />);
    expect(busy).toContain('Waiting for the store');
    expect(busy).not.toContain('<button');
  });
});
