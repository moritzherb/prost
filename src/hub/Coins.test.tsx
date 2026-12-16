import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cleanCoins } from '../economy/coins';
import * as page from './Coins';
import { Balance, coinLabel, Earn, Packs } from './Coins';

const coins = cleanCoins({
  balance: 1250,
  history: [],
  rules: { short: 5, medium: 10, long: 15, session: null, first_of_day: 5 },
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
    expect(coinLabel({ id: 6, kind: 'wheel', amount: 20, at, game: null }, nameOf)).toBe('Wheel of Luck bonus');
    expect(coinLabel({ id: 7, kind: 'refund', amount: 250, at, game: null }, nameOf)).toBe('Refund');
    expect(coinLabel({ id: 8, kind: 'iap', amount: 500, at, game: null }, nameOf)).toBe('Dice Coins bought');
    expect(coinLabel({ id: 9, kind: 'revoke', amount: -500, at, game: null }, nameOf)).toBe('Refunded purchase');
  });
});

describe('rewarded ads on the Dice Coins page', () => {
  it('has no ad of its own: the ad belongs to a finished game (E3), and the page says so', () => {
    expect(Object.keys(page)).not.toContain('AdOffers');
    expect(renderToStaticMarkup(<Earn coins={coins} />)).toContain('After a game in the app you can choose to watch an ad: the Wheel of Luck then multiplies that game’s coins.');
  });
});

describe('coin packages on the Dice Coins page', () => {
  const packs = [
    { product: 'dice_coins_500', coins: 500, price: '0,99 €' },
    { product: 'dice_coins_10000', coins: 10000, price: '12,99 €' },
  ];
  it('shows nothing without packages (outside the store app, or none sold yet)', () => {
    expect(renderToStaticMarkup(<Packs packs={[]} busy={null} onBuy={() => {}} />)).toBe('');
  });
  it('shows the server amount with the store price, and no buttons while one purchase runs', () => {
    const idle = renderToStaticMarkup(<Packs packs={packs} busy={null} onBuy={() => {}} />);
    expect(idle).toContain('10,000 Dice Coins');
    expect(idle).toContain('12,99 €');
    expect([...idle.matchAll(/<button/g)]).toHaveLength(2);
    const busy = renderToStaticMarkup(<Packs packs={packs} busy="dice_coins_500" onBuy={() => {}} />);
    expect(busy).toContain('Waiting for the store');
    expect(busy).not.toContain('<button');
  });

  it('says refunds go through Apple or Google under their policies, without promising one (E14)', () => {
    const h = renderToStaticMarkup(<Packs packs={packs} busy={null} onBuy={() => {}} />);
    expect(h).toContain('You can ask Apple or Google for a refund under their refund policies; if they grant it, the coins from that purchase that are still unspent are taken back.');
  });
});
