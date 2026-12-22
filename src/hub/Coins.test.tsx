import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cleanCoins } from '../economy/coins';
import * as page from './Coins';
import { cleanChallenges } from '../economy/challenges';
import { Balance, Challenges, coinLabel, Earn, Packs } from './Coins';

const coins = cleanCoins({
  balance: 1250,
  history: [],
  rules: { short: 5, medium: 10, long: 15, session: null, first_of_day: 5 },
})!;

/** What the page says, as a screen reader gets it. */
const read = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

describe('wallet page', () => {
  it('shows the balance the server sent', () => {
    expect(read(renderToStaticMarkup(<Balance coins={coins} />))).toMatch(/^1,250 Dice/);
  });

  it('lists what a game pays and leaves out amounts still open', () => {
    const html = renderToStaticMarkup(<Earn coins={coins} />);
    expect([...html.matchAll(/class="dice[^"]*">([^<]+)</g)].map((m) => m[1])).toEqual(['+5', '+10', '+15', '+5']);
    expect(html).not.toContain('Open-ended game');
    expect(html).toContain('Premium doesn’t change rewards.');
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
    expect(coinLabel({ id: 4, kind: 'shop', amount: -250, at, game: null }, nameOf)).toBe('Spent');
    expect(coinLabel({ id: 6, kind: 'wheel', amount: 20, at, game: null }, nameOf)).toBe('Wheel of Luck bonus');
    expect(coinLabel({ id: 7, kind: 'refund', amount: 250, at, game: null }, nameOf)).toBe('Refund');
    expect(coinLabel({ id: 8, kind: 'iap', amount: 500, at, game: null }, nameOf)).toBe('Bought');
    expect(coinLabel({ id: 9, kind: 'revoke', amount: -500, at, game: null }, nameOf)).toBe('Refunded purchase');
  });
});

describe('rewarded ads on the wallet page', () => {
  it('has no ad of its own: the ad belongs to a finished game (E3), and the page says so', () => {
    expect(Object.keys(page)).not.toContain('AdOffers');
    expect(renderToStaticMarkup(<Earn coins={coins} />)).toContain('You collect the reward on the home screen. When the app offers an ad there, the Wheel of Luck can multiply it.');
  });
});

describe('coin packages on the wallet page', () => {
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

  it('shows challenges only when there are some, with progress and a claim once done', () => {
    expect(renderToStaticMarkup(<Challenges list={[]} busy={null} onClaim={() => {}} />)).toBe('');
    const list = cleanChallenges({
      challenges: [
        { id: 'a', period: 'daily', metric: 'games', target: 3, progress: 1, coins: 15, claimed: false, ends_at: '2026-12-17T10:00:00Z' },
        { id: 'b', period: 'weekly', metric: 'wins', target: 2, progress: 2, coins: 50, claimed: false, ends_at: '2026-12-21T10:00:00Z' },
        { id: 'c', period: 'daily', metric: 'tried', target: 2, progress: 2, coins: 15, claimed: true, ends_at: '2026-12-17T10:00:00Z' },
        { id: 'd', period: 'daily', metric: 'long', target: 1, progress: 0, coins: 15, claimed: false, ends_at: '2026-12-17T10:00:00Z' },
      ],
    });
    const html = renderToStaticMarkup(<Challenges list={list} busy={null} onClaim={() => {}} />);
    expect(html).toContain('Finish 3 games');
    expect(html).toContain('Today · 1 of 3');
    expect(html).toContain('Win 2 room games');
    expect(html).toContain('Finish 1 long game at its full length');
    expect(read(html)).toContain('Claim +50 Dice');
    expect(html).toContain('Claimed');
    expect(coinLabel({ id: 1, kind: 'challenge', amount: 15, at: 0, game: null }, () => undefined)).toBe('Challenge');
    expect(coinLabel({ id: 2, kind: 'achievement', amount: 100, at: 0, game: null }, () => undefined)).toBe('Achievement');
    expect(coinLabel({ id: 3, kind: 'ad', amount: 20, at: 0, game: null }, () => undefined)).toBe('Ad watched');
    expect(coinLabel({ id: 4, kind: 'reconcile', amount: -15, at: 0, game: null }, () => undefined)).toBe('Duplicate challenge reward taken back');
  });
});
